"""Loads out/bloodyframes.dll from Python: Film(folder with film.json).frame(t) gives the drawing commands as a numpy array."""
import ctypes as C, os, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); D = None
def lib():
    global D
    if D is None:
        D = C.CDLL(os.path.join(HERE, '..', 'out', 'bloodyframes.dll')); F = C.POINTER(C.c_float)
        for n, a, r in (('bf_open', [C.c_char_p, C.c_size_t], C.c_uint64), ('bf_paths', [C.c_uint64, F, C.c_size_t], C.c_uint64), ('bf_frame', [C.c_uint64, C.c_double, F, C.c_size_t], C.c_uint64), ('blood_last_trap_msg', [], C.c_char_p)): f = getattr(D, n); f.argtypes = a; f.restype = r
    return D
class Film:
    def __init__(s, d):
        j = open(d + '/film.json', 'rb').read(); s.h = lib().bf_open(j, len(j)); s.b = (C.c_float * (1 << 20))()
        if not s.h: raise SystemExit(f'the engine cannot read {d}/film.json: {lib().blood_last_trap_msg()}')
        v = s.get(lib().bf_paths(s.h, s.b, 1 << 20)); s.paths = []; i = 0
        while i < len(v): n = int(v[i]); s.paths.append(v[i + 1:i + 1 + n]); i += 1 + n
    def get(s, n):
        if not n or n > 1 << 20: raise SystemExit(f'engine: {n} {lib().blood_last_trap_msg()}')
        return np.ctypeslib.as_array(s.b)[:n].copy()
    def frame(s, t): return s.get(lib().bf_frame(s.h, t, s.b, 1 << 20))
