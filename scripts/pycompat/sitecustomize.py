"""Compatibility shim: restore os.memfd_create when the interpreter lacks it.

The uv-managed standalone CPython used for the vLLM serving venv is built in a
way that does not expose os.memfd_create, even though the running kernel
supports the memfd_create(2) syscall. vLLM's KV-offload SharedOffloadRegion
calls os.memfd_create() for the multi-segment reservation mapping, so the
engine core crashes at startup with AttributeError whenever KV offloading
(CPUOffloadingSpec / TieringOffloadingSpec) is enabled.

This module is auto-imported by the `site` machinery at interpreter startup
when its directory is on PYTHONPATH. It defines os.memfd_create via ctypes
(libc wrapper if present, else the raw syscall) with identical semantics, so
every vLLM process (API server, engine core subprocess) gets the attribute.
It is a no-op on interpreters that already provide os.memfd_create.
"""

import os

if not hasattr(os, "memfd_create"):
    import ctypes
    import ctypes.util

    _MFD_CLOEXEC = 0x0001
    # memfd_create syscall numbers by machine (see <asm/unistd_64.h>, unistd_32.h).
    _SYS_MEMFD_CREATE = {
        "x86_64": 319,
        "aarch64": 279,
        "ppc64le": 360,
        "s390x": 350,
    }

    _libc = ctypes.CDLL(ctypes.util.find_library("c") or "libc.so.6", use_errno=True)

    def memfd_create(name, flags=_MFD_CLOEXEC):  # noqa: D401 - mirror os.memfd_create
        name_b = name.encode() if isinstance(name, str) else bytes(name)
        if hasattr(_libc, "memfd_create"):
            _libc.memfd_create.restype = ctypes.c_int
            _libc.memfd_create.argtypes = [ctypes.c_char_p, ctypes.c_uint]
            fd = _libc.memfd_create(name_b, int(flags))
        else:
            import platform

            syscall_no = _SYS_MEMFD_CREATE.get(platform.machine())
            if syscall_no is None:
                raise OSError(
                    "memfd_create unavailable and syscall number unknown for "
                    f"machine {platform.machine()!r}"
                )
            _libc.syscall.restype = ctypes.c_long
            fd = _libc.syscall(
                ctypes.c_long(syscall_no), name_b, ctypes.c_uint(int(flags))
            )
        if fd < 0:
            err = ctypes.get_errno()
            raise OSError(err, os.strerror(err))
        return int(fd)

    os.memfd_create = memfd_create
    if not hasattr(os, "MFD_CLOEXEC"):
        os.MFD_CLOEXEC = _MFD_CLOEXEC
