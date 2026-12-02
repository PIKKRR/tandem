"""Pequeñas ayudas para generar textos de usuario en su idioma."""


def user_language(user) -> str:
    """Devuelve 'en' o 'es' para un usuario, con español como respaldo."""

    language = getattr(user, "language", None)
    return "en" if language == "en" else "es"


def tr(language: str | None, es: str, en: str) -> str:
    """Elige el texto español o inglés según el idioma indicado."""

    return en if language == "en" else es


DEFAULT_NAMES = {
    "Comida": "Food",
    "Transporte": "Transport",
    "Ocio": "Fun",
    "Casa": "Home",
    "Salud": "Health",
    "Otros": "Other",
}


def localized_name(language: str | None, name: str) -> str:
    """Traduce solo los nombres de ejemplo creados por Tandem."""

    return DEFAULT_NAMES.get(name, name) if language == "en" else name
