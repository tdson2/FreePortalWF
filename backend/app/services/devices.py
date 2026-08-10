import logging
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.models import Device
from app.services import dnsmasq, network, wifi_ap

logger = logging.getLogger("freeportal.devices")
settings = get_settings()


async def _apply_access_rules(device: Device, ap_ip: str | None) -> None:
    """Make the iptables state match device.is_blocked / is_portal_authorized.
    Idempotent — safe to call every poll, and used for the immediate-effect
    path (admin block/unblock, portal registration) too.
    """
    if not device.last_ip:
        return
    ip = device.last_ip
    portal_gate = settings.portal_enabled and not device.is_portal_authorized
    should_block = device.is_blocked or portal_gate

    try:
        if should_block:
            await network.block_device(ip)
        else:
            await network.unblock_device(ip)

        if ap_ip:
            if portal_gate:
                await network.add_portal_redirect(ip, ap_ip, settings.portal_port)
            else:
                await network.remove_portal_redirect(ip, ap_ip, settings.portal_port)
    except RuntimeError:
        # iptables needs root and isn't set up yet (missing sudoers rule) —
        # don't let that block tracking the device itself.
        logger.debug("could not sync access rules for %s", ip, exc_info=True)


async def sync_devices(db: AsyncSession) -> list[Device]:
    """Reconcile the AP's ARP/neighbor table against the devices table:
    upsert known devices, enforce block/portal iptables rules, ensure each
    has an accounting rule, and mark who's currently online. Hostnames, when
    available, are enriched from NetworkManager's DHCP lease file
    (best-effort — see dnsmasq.py).
    """
    neighbors = await wifi_ap.list_neighbors()
    leases = await dnsmasq.read_leases()
    hostname_by_mac = {lease.mac_address: lease.hostname for lease in leases if lease.hostname}
    ap_ip = await wifi_ap.get_ap_ip()

    online_macs = {mac for mac, _ip in neighbors}

    result = await db.execute(select(Device))
    existing_by_mac = {d.mac_address: d for d in result.scalars().all()}

    now = datetime.utcnow()

    for mac, ip in neighbors:
        device = existing_by_mac.get(mac)
        if device is None:
            device = Device(mac_address=mac, first_seen=now)
            db.add(device)
            existing_by_mac[mac] = device
        device.last_ip = ip
        if mac in hostname_by_mac:
            device.last_hostname = hostname_by_mac[mac]
        device.last_seen = now

        await _apply_access_rules(device, ap_ip)
        try:
            await network.ensure_device_accounted(ip)
        except RuntimeError:
            logger.debug("could not add accounting rule for %s", ip, exc_info=True)

    await db.flush()
    await db.commit()

    result = await db.execute(select(Device))
    all_devices = result.scalars().all()

    for device in all_devices:
        device.__dict__["is_online"] = device.mac_address in online_macs  # transient, not persisted

    return list(all_devices)


async def set_device_blocked(db: AsyncSession, device: Device, blocked: bool) -> Device:
    device.is_blocked = blocked
    await _apply_access_rules(device, await wifi_ap.get_ap_ip())
    await db.commit()
    await db.refresh(device)
    return device


async def rename_device(db: AsyncSession, device: Device, friendly_name: str) -> Device:
    device.friendly_name = friendly_name.strip()[:128]
    await db.commit()
    await db.refresh(device)
    return device


async def authorize_portal(db: AsyncSession, device: Device, name: str, phone: str) -> Device:
    device.is_portal_authorized = True
    device.portal_name = name.strip()[:128]
    device.portal_phone = phone.strip()[:32]
    device.portal_authorized_at = datetime.utcnow()
    await _apply_access_rules(device, await wifi_ap.get_ap_ip())
    await db.commit()
    await db.refresh(device)
    return device


async def find_device_by_ip(db: AsyncSession, ip: str) -> Device | None:
    result = await db.execute(select(Device).where(Device.last_ip == ip))
    return result.scalar_one_or_none()
