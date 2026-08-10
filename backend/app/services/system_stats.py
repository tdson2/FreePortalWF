import psutil

from app.core.config import get_settings

settings = get_settings()


def get_host_stats() -> dict:
    cpu_percent = psutil.cpu_percent(interval=None)
    mem = psutil.virtual_memory()
    net_io = psutil.net_io_counters(pernic=True)
    wan = net_io.get(settings.wan_interface)
    ap = net_io.get(settings.ap_interface)

    return {
        "cpu_percent": cpu_percent,
        "memory_percent": mem.percent,
        "memory_used_mb": round(mem.used / 1024 / 1024, 1),
        "memory_total_mb": round(mem.total / 1024 / 1024, 1),
        "wan_interface": {
            "name": settings.wan_interface,
            "rx_bytes": wan.bytes_recv if wan else 0,
            "tx_bytes": wan.bytes_sent if wan else 0,
        },
        "ap_interface": {
            "name": settings.ap_interface,
            "rx_bytes": ap.bytes_recv if ap else 0,
            "tx_bytes": ap.bytes_sent if ap else 0,
        },
    }
