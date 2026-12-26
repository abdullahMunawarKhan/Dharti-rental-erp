"""Our villages and machines: what the speech-to-text should hear right, and how villages are spelled.

Deepgram's Hindi model writes Devanagari, so keyterms are in Devanagari. The server stores villages by their
English name, so the agent sends the English name (see english_village). Village names follow the demo list in
server/sql/010_seed_demo.sql; update both when Dharti's real 40 villages are known.
"""
import unicodedata

MACHINES = [
    "रोटावेटर", "ट्रैक्टर", "सीड ड्रिल", "हार्वेस्टर", "कंबाइन हार्वेस्टर", "स्ट्रॉ रीपर",
    "स्प्रेयर", "पंप", "बीघा", "एकड़", "सोयाबीन", "गेहूँ", "धरती",
]

# (English name as stored on the server, Hindi name as spoken)
VILLAGES = [
    ("Sanwer", "सांवेर"), ("Mangliya", "मांगलिया"), ("Dakachya", "डकाच्या"), ("Shipra", "शिप्रा"),
    ("Chandrawatiganj", "चंद्रावतीगंज"), ("Kadwali", "कड़वाली"), ("Pipliya Kumar", "पिपलिया कुमार"), ("Ajnod", "अजनोद"),
    ("Depalpur", "देपालपुर"), ("Betma", "बेटमा"), ("Gautampura", "गौतमपुरा"), ("Banedia", "बनेडिया"),
    ("Dhannad", "धन्नड़"), ("Bhawrasla", "भवरासला"), ("Hasalpur", "हासलपुर"), ("Atahada", "अटाहेड़ा"),
    ("Mhow", "महू"), ("Manpur", "मानपुर"), ("Simrol", "सिमरोल"), ("Choral", "चोरल"),
    ("Kodariya", "कोदरिया"), ("Harsola", "हरसोला"), ("Badgonda", "बड़गोंदा"), ("Gawli Palasia", "गवली पलासिया"),
    ("Rau", "राऊ"), ("Rangwasa", "रंगवासा"), ("Pigdamber", "पिगडंबर"), ("Bijalpur", "बिजलपुर"),
    ("Umaria", "उमरिया"), ("Asrawad", "असरावद"), ("Palda", "पालदा"), ("Jamli", "जामली"),
    ("Hatod", "हातोद"), ("Kampel", "कंपेल"), ("Khudel", "खुडेल"), ("Tillor Khurd", "तिल्लौर खुर्द"),
    ("Bhagora", "भगोरा"), ("Kanadiya", "कनाड़िया"), ("Arandia", "अरंडिया"), ("Bicholi Mardana", "बिचौली मर्दाना"),
]

KEYTERMS = MACHINES + [hi for _, hi in VILLAGES]

# For the agent's instructions: "Sanwer (सांवेर), Mangliya (मांगलिया), ..."
VILLAGE_LIST = ", ".join(f"{en} ({hi})" for en, hi in VILLAGES)


def _key(name: str) -> str:
    return unicodedata.normalize("NFC", " ".join(name.split())).casefold()


_LOOKUP = {_key(n): en for en, hi in VILLAGES for n in (en, hi)}


def english_village(name: str) -> str:
    """Our English spelling for a village said in Hindi or English; unknown names are returned unchanged."""
    return _LOOKUP.get(_key(name), name.strip())
