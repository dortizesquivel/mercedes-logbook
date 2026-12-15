from __future__ import annotations

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er, selector
from homeassistant.loader import IntegrationNotFound, async_get_integration
import voluptuous as vol

from .const import (
    CONF_BATTERY_CAPACITY,
    CONF_INACTIVITY_TIMEOUT,
    CONF_MIN_TRIP_DISTANCE,
    CONF_ODOMETER_ENTITY,
    CONF_RANGE_ENTITY,
    CONF_SOC_ENTITY,
    CONF_TRACKER_ENTITY,
    DEFAULT_INACTIVITY_TIMEOUT,
    DEFAULT_MIN_DISTANCE,
    DOMAIN,
    MBAPI2020_DOMAIN,
)

# How mbapi2020 names each entity this integration reads: its unique_id is
# "<vin>_<key>", its default entity_id "<car name>_<display name>". Either
# is enough to recognise it, so a renamed entity_id is still found.
_MBAPI2020_ENTITIES = {
    CONF_ODOMETER_ENTITY: ("sensor", "_odometer", "_odometer"),
    CONF_TRACKER_ENTITY: ("device_tracker", "_tracker", "_device_tracker"),
    CONF_SOC_ENTITY: ("sensor", "_soc", "_state_of_charge"),
    CONF_RANGE_ENTITY: ("sensor", "_rangeelectrickm", "_range_electric"),
}


def _suggest_mbapi2020_entities(hass: HomeAssistant) -> dict:
    """Pre-select the mbapi2020 entities of one car, if there is one.

    Entities are grouped by device so all suggestions belong to the same
    vehicle when the account has several; the first car with an odometer
    wins. Nothing is suggested when mbapi2020 isn't set up.
    """
    registry = er.async_get(hass)
    by_device: dict[str | None, dict] = {}
    for entry in registry.entities.values():
        if entry.platform != MBAPI2020_DOMAIN or entry.disabled_by:
            continue
        for key, (domain, uid_suffix, eid_suffix) in _MBAPI2020_ENTITIES.items():
            if entry.domain != domain:
                continue
            if (entry.unique_id or "").lower().endswith(uid_suffix) or entry.entity_id.endswith(eid_suffix):
                by_device.setdefault(entry.device_id, {}).setdefault(key, entry.entity_id)
    for found in by_device.values():
        if CONF_ODOMETER_ENTITY in found:
            return found
    return {}


# Where to get mbapi2020 when it's missing: its page in HACS, and its setup,
# both opened on the user's own Home Assistant by my.home-assistant.io.
MBAPI2020_LINKS = {
    "hacs_url": "https://my.home-assistant.io/redirect/hacs_repository/?owner=ReneNulschDE&repository=mbapi2020&category=integration",
    "setup_url": f"https://my.home-assistant.io/redirect/config_flow_start/?domain={MBAPI2020_DOMAIN}",
}


async def _mbapi2020_missing_step(hass: HomeAssistant) -> str | None:
    """The step that explains how to get mbapi2020, or None when it's set up."""
    if hass.config_entries.async_entries(MBAPI2020_DOMAIN) or _suggest_mbapi2020_entities(hass):
        return None
    try:
        await async_get_integration(hass, MBAPI2020_DOMAIN)
    except IntegrationNotFound:
        return "install_mbapi2020"
    return "setup_mbapi2020"


def _build_schema(values: dict) -> vol.Schema:
    """Form schema. `values` are shown pre-filled but never forced: the
    detected entities on first setup, the current settings in options."""

    def suggested(key: str) -> dict:
        return {"suggested_value": values.get(key)} if values.get(key) is not None else {}

    return vol.Schema(
        {
            vol.Required(CONF_ODOMETER_ENTITY, description=suggested(CONF_ODOMETER_ENTITY)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor")
            ),
            vol.Required(CONF_TRACKER_ENTITY, description=suggested(CONF_TRACKER_ENTITY)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="device_tracker")
            ),
            vol.Required(CONF_SOC_ENTITY, description=suggested(CONF_SOC_ENTITY)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor")
            ),
            vol.Optional(CONF_RANGE_ENTITY, description=suggested(CONF_RANGE_ENTITY)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor")
            ),
            # No default: usable capacity differs per model and a wrong
            # one silently skews every kWh figure.
            vol.Required(CONF_BATTERY_CAPACITY, description=suggested(CONF_BATTERY_CAPACITY)): selector.NumberSelector(
                selector.NumberSelectorConfig(min=5, max=250, step=0.1, mode="box", unit_of_measurement="kWh")
            ),
            vol.Required(
                CONF_INACTIVITY_TIMEOUT,
                default=values.get(CONF_INACTIVITY_TIMEOUT, DEFAULT_INACTIVITY_TIMEOUT),
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=2, max=60, step=1, mode="box", unit_of_measurement="min")
            ),
            vol.Required(
                CONF_MIN_TRIP_DISTANCE,
                default=values.get(CONF_MIN_TRIP_DISTANCE, DEFAULT_MIN_DISTANCE),
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0.1, max=5, step=0.1, mode="box", unit_of_measurement="km")
            ),
        }
    )


def _validate(hass: HomeAssistant, user_input: dict) -> dict:
    errors = {}
    for entity_key in (CONF_ODOMETER_ENTITY, CONF_TRACKER_ENTITY, CONF_SOC_ENTITY):
        if hass.states.get(user_input[entity_key]) is None:
            errors[entity_key] = "entity_not_found"
    return errors


class MercedesTripsConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1
    # 2: the integration was renamed Mercedes Logbook (see async_migrate_entry).
    MINOR_VERSION = 2

    async def async_step_user(self, user_input=None):
        # Without mbapi2020 there's nothing to pick: say how to get it first.
        # Its step can still go on, for entities from somewhere else.
        if user_input is None and (step := await _mbapi2020_missing_step(self.hass)):
            return self.async_show_form(step_id=step, description_placeholders=MBAPI2020_LINKS)
        return await self._entities_form(user_input)

    async def async_step_install_mbapi2020(self, user_input=None):
        return await self._entities_form()

    async_step_setup_mbapi2020 = async_step_install_mbapi2020

    async def _entities_form(self, user_input=None):
        errors = {}

        if user_input is not None:
            errors = _validate(self.hass, user_input)
            if not errors:
                await self.async_set_unique_id(DOMAIN)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title="Mercedes Logbook", data=user_input)

        return self.async_show_form(
            step_id="user",
            data_schema=_build_schema(user_input or _suggest_mbapi2020_entities(self.hass)),
            errors=errors,
        )

    @staticmethod
    def async_get_options_flow(config_entry):
        return MercedesTripsOptionsFlow()


class MercedesTripsOptionsFlow(config_entries.OptionsFlow):
    async def async_step_init(self, user_input=None):
        errors = {}

        if user_input is not None:
            errors = _validate(self.hass, user_input)
            if not errors:
                return self.async_create_entry(title="", data=user_input)

        current = {**self.config_entry.data, **self.config_entry.options}
        return self.async_show_form(
            step_id="init",
            data_schema=_build_schema(user_input or current),
            errors=errors,
        )
