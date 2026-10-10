"""Phrase of the day: one phrase per day, picked by today's date (same all day)."""

import datetime

# phrase, romanization ("" if not needed), language, English meaning
PHRASES = [
    ("好了", "hǎo le", "Mandarin", "It's ready."),
    ("¡Listo!", "", "Spanish", "Ready!"),
    ("Tapos na", "", "Tagalog", "It's done."),
    ("できた", "dekita", "Japanese", "It's done."),
    ("Xong rồi", "", "Vietnamese", "All done."),
    ("食咗飯未呀？", "sik jo faan mei a", "Cantonese",
     "Have you eaten yet? (a common, caring greeting)"),
    ("Mi casa es tu casa", "", "Spanish", "My house is your house."),
    ("Salamat po", "", "Tagalog", "Thank you (said with respect to an elder)."),
    ("いただきます", "itadakimasu", "Japanese", "I humbly receive (said before eating)."),
    ("慢慢來", "maan maan loi", "Cantonese", "Take your time."),
]


def phrase_of_the_day(today=None):
    """Return (phrase, romanization, language, meaning) for today."""
    today = today or datetime.date.today()
    return PHRASES[today.toordinal() % len(PHRASES)]
