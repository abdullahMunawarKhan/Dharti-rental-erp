"""Words the speech-to-text should get right: our villages and machines.

Deepgram's Hindi model writes Devanagari, so the terms are in Devanagari. Village names follow the demo list in
server/sql/010_seed_demo.sql; update both when Dharti's real 40 villages are known. Used only by STTs that
support keyterms (Deepgram); others ignore them.
"""

MACHINES = [
    "रोटावेटर", "ट्रैक्टर", "सीड ड्रिल", "हार्वेस्टर", "कंबाइन हार्वेस्टर", "स्ट्रॉ रीपर",
    "स्प्रेयर", "पंप", "बीघा", "एकड़", "सोयाबीन", "गेहूँ", "धरती",
]

VILLAGES = [
    "सांवेर", "मांगलिया", "डकाच्या", "शिप्रा", "चंद्रावतीगंज", "कड़वाली", "पिपलिया कुमार", "अजनोद",
    "देपालपुर", "बेटमा", "गौतमपुरा", "बनेडिया", "धन्नड़", "भवरासला", "हासलपुर", "अटाहेड़ा",
    "महू", "मानपुर", "सिमरोल", "चोरल", "कोदरिया", "हरसोला", "बड़गोंदा", "गवली पलासिया",
    "राऊ", "रंगवासा", "पिगडंबर", "बिजलपुर", "उमरिया", "असरावद", "पालदा", "जामली",
    "हातोद", "कंपेल", "खुडेल", "तिल्लौर खुर्द", "भगोरा", "कनाड़िया", "अरंडिया", "बिचौली मर्दाना",
]

KEYTERMS = MACHINES + VILLAGES
