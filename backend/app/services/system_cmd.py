"""Thin wrapper around subprocess for the fixed set of system commands the
portal needs to run (nmcli, iptables, ip, sudo).

Every call site passes a static argv list built from validated/whitelisted
values (interface names and numeric settings from Settings, never raw user
strings), so there is no shell involved and no injection surface.
"""

import asyncio
import logging
from dataclasses import dataclass

logger = logging.getLogger("freeportal.system_cmd")


@dataclass
class CommandResult:
    returncode: int
    stdout: str
    stderr: str

    @property
    def ok(self) -> bool:
        return self.returncode == 0


async def run(argv: list[str], check: bool = False) -> CommandResult:
    logger.debug("running: %s", " ".join(argv))
    try:
        proc = await asyncio.create_subprocess_exec(
            *argv,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except FileNotFoundError as exc:
        # Binary not installed (e.g. iptables/nmcli missing on a dev machine
        # without the networking stack). Callers already treat a non-ok
        # result as "nothing to report" via .ok.
        result = CommandResult(returncode=127, stdout="", stderr=str(exc))
        if check:
            raise RuntimeError(f"command not found: {' '.join(argv)}: {exc}") from exc
        return result

    stdout_b, stderr_b = await proc.communicate()
    result = CommandResult(
        returncode=proc.returncode or 0,
        stdout=stdout_b.decode(errors="replace"),
        stderr=stderr_b.decode(errors="replace"),
    )
    if check and not result.ok:
        logger.error("command failed (%s): %s", " ".join(argv), result.stderr.strip())
        raise RuntimeError(f"command failed: {' '.join(argv)}: {result.stderr.strip()}")
    return result
