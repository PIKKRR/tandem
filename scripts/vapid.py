"""Generador de claves VAPID sin dependencias externas.

Implementa lo mínimo necesario de P-256 para crear un par de claves y
serializar la privada como PKCS#8 PEM, que es lo que espera pywebpush.
"""

from __future__ import annotations

import base64
import secrets
import textwrap

P = 0xFFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF
A = P - 3
B = 0x5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B
GX = 0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296
GY = 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5
N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


def _inverse(value: int) -> int:
    return pow(value, P - 2, P)


def _add(
    first: tuple[int, int] | None, second: tuple[int, int] | None
) -> tuple[int, int] | None:
    if first is None:
        return second
    if second is None:
        return first
    x1, y1 = first
    x2, y2 = second
    if x1 == x2 and (y1 + y2) % P == 0:
        return None
    if first == second:
        slope = (3 * x1 * x1 + A) * _inverse(2 * y1) % P
    else:
        slope = (y2 - y1) * _inverse(x2 - x1) % P
    x3 = (slope * slope - x1 - x2) % P
    y3 = (slope * (x1 - x3) - y1) % P
    return x3, y3


def _multiply(scalar: int, point: tuple[int, int]) -> tuple[int, int]:
    result: tuple[int, int] | None = None
    addend: tuple[int, int] | None = point
    while scalar:
        if scalar & 1:
            result = _add(result, addend)
        addend = _add(addend, addend)
        scalar >>= 1
    assert result is not None
    return result


def _int_bytes(value: int, length: int = 32) -> bytes:
    return value.to_bytes(length, "big")


def _der_length(length: int) -> bytes:
    if length < 0x80:
        return bytes([length])
    raw = length.to_bytes((length.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(raw)]) + raw


def _der(tag: int, content: bytes) -> bytes:
    return bytes([tag]) + _der_length(len(content)) + content


def _der_integer(value: int) -> bytes:
    raw = value.to_bytes(max(1, (value.bit_length() + 7) // 8), "big")
    if raw[0] & 0x80:
        raw = b"\x00" + raw
    return _der(0x02, raw)


def _der_oid(encoded: bytes) -> bytes:
    return _der(0x06, encoded)


def generate() -> tuple[str, str]:
    """Devuelve (clave pública base64url, clave privada PKCS#8 PEM)."""

    private = secrets.randbelow(N - 1) + 1
    public_x, public_y = _multiply(private, (GX, GY))
    raw_public = b"\x04" + _int_bytes(public_x) + _int_bytes(public_y)

    ec_private_key = _der(
        0x30,
        _der_integer(1)
        + _der(0x04, _int_bytes(private))
        + _der(0xA0, _der_oid(bytes.fromhex("2a8648ce3d030107")))
        + _der(0xA1, _der(0x03, b"\x00" + raw_public)),
    )
    algorithm = _der(
        0x30,
        _der_oid(bytes.fromhex("2a8648ce3d0201"))
        + _der_oid(bytes.fromhex("2a8648ce3d030107")),
    )
    pkcs8 = _der(0x30, _der_integer(0) + algorithm + _der(0x04, ec_private_key))

    pem_body = base64.b64encode(pkcs8).decode("ascii")
    pem = (
        "-----BEGIN PRIVATE KEY-----\n"
        + "\n".join(textwrap.wrap(pem_body, 64))
        + "\n-----END PRIVATE KEY-----\n"
    )
    public = base64.urlsafe_b64encode(raw_public).decode("ascii").rstrip("=")
    return public, pem
