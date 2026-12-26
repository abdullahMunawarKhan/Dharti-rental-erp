import { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Lightweight bilingual dictionary. The EN / हिंदी toggle swaps the key
 * marketing + interaction labels between English and Hindi. Technical
 * terminology from the spec (Smart Batching, khata, outbox, etc.) stays
 * consistent in both languages.
 */
const dict = {
  en: {
    'nav.services': 'Services',
    'nav.modules': 'Modules',
    'nav.app': 'Farmer App',
    'nav.controller': 'Controller & Batching',
    'nav.fleet': 'Fleet Health',
    'nav.analytics': 'Analytics',
    'nav.demo': 'Request Demo',
    'nav.menu': 'Menu',

    'hero.badge': 'Live across 40 villages near Indore',
    'hero.headlineA': 'The Digital Backbone of',
    'hero.headlineB': 'Farm Machinery Rentals',
    'hero.sub':
      'Replacing phone calls, missed calls, WhatsApp voice notes, paper diaries and khata credit books for 40 villages near Indore.',
    'hero.cta1': 'Explore Live Modules',
    'hero.cta2': 'View 30-Sec Fleet Health Demo',
    'hero.stat1': '1,200+ Farmers',
    'hero.stat2': '40 Villages',
    'hero.stat3': '8 Tractors • 5 Seed Drills • 2 Combine Harvesters • 2 Straw Reapers',
    'hero.stat4': '10 Fixed Operators',

    'status.available': 'Available',
    'status.inProgress': 'In Progress',
    'status.underRepair': 'Under Repair',
    'status.pending': 'Pending',
    'status.completed': 'Completed',
    'status.incomplete': 'Incomplete',
    'status.draft': 'Draft',

    'season.monsoon': 'Monsoon (Soybean)',
    'season.winter': 'Winter (Wheat)',

    'common.perHour': '/ hour',
    'common.perAcre': '/ acre',
    'common.perDay': '/ day',
    'common.book': 'Book Now',
    'common.live': 'Live',

    'services.title': 'Rental Services & Pricing',
    'services.subtitle':
      'Transparent, GST-exempt farm machine hire with live availability across the village cluster.',
    'services.gst': 'GST-exempt',
    'services.straw':
      'Straw Reaper — available on request for residue management; pricing shared per village cluster.',

    'modules.title': '11 Core Functional Modules',
    'modules.subtitle':
      'Everything Dharti runs on — from the first inbound call to the final khata settlement.',

    'app.title': 'Interactive Farmer App Experience',
    'app.subtitle':
      'The exact flow a farmer sees on their phone — in their own language.',

    'controller.title': 'Controller Dashboard & Nearby Smart-Batching',
    'controller.subtitle':
      'One screen for callbacks, allocations and diesel-saving batch suggestions.',

    'fleet.title': 'Fleet Health & Spares',
    'fleet.subtitle': 'A 30-second judge demo: from breakdown to reassignment.',
    'fleet.alertReady': 'Alert sent in Hindi',

    'advisory.title': 'Weather & Government Advisory',
    'advisory.subtitle':
      'Village-level weather alerts paired with live government announcements.',

    'analytics.title': 'Owner Unit Economics',
    'analytics.subtitle':
      'Net profit per machine, khata dues and subsidy tracking — at a glance.',

    'footer.tagline': 'The digital backbone of farm machinery rentals.',
    'footer.note':
      'Dharti Agri Rentals — Built for Indore\u2019s 40 farming villages. Farm machine hire carries no GST.',
  },
  hi: {
    'nav.services': 'सेवाएं',
    'nav.modules': 'मॉड्यूल',
    'nav.app': 'किसान ऐप',
    'nav.controller': 'कंट्रोलर और बैचिंग',
    'nav.fleet': 'फ्लीट हेल्थ',
    'nav.analytics': 'एनालिटिक्स',
    'nav.demo': 'डेमो माँगें',
    'nav.menu': 'मेन्यू',

    'hero.badge': 'इंदौर के 40 गाँवों में लाइव',
    'hero.headlineA': 'खेती मशीन किराये की',
    'hero.headlineB': 'डिजिटल रीढ़',
    'hero.sub':
      'इंदौर के 40 गाँवों के लिए फ़ोन कॉल, छूटी कॉल, WhatsApp वॉइस नोट, कागज़ी डायरी और खाता उधार बुक की जगह।',
    'hero.cta1': 'लाइव मॉड्यूल देखें',
    'hero.cta2': '30-सेकंड फ्लीट हेल्थ डेमो देखें',
    'hero.stat1': '1,200+ किसान',
    'hero.stat2': '40 गाँव',
    'hero.stat3': '8 ट्रैक्टर • 5 सीड ड्रिल • 2 कंबाइन हार्वेस्टर • 2 स्ट्रॉ रीपर',
    'hero.stat4': '10 फिक्स ऑपरेटर',

    'status.available': 'उपलब्ध',
    'status.inProgress': 'प्रगति में',
    'status.underRepair': 'मरम्मत में',
    'status.pending': 'बाकी',
    'status.completed': 'पूरा हुआ',
    'status.incomplete': 'अधूरा',
    'status.draft': 'ड्राफ्ट',

    'season.monsoon': 'मानसून (सोयाबीन)',
    'season.winter': 'सर्दी (गेहूँ)',

    'common.perHour': '/ घंटा',
    'common.perAcre': '/ एकड़',
    'common.perDay': '/ दिन',
    'common.book': 'अभी बुक करें',
    'common.live': 'लाइव',

    'services.title': 'किराया सेवाएं और दाम',
    'services.subtitle':
      'पारदर्शी, GST-मुक्त कृषि मशीन किराया — पूरे विलेज क्लस्टर में लाइव उपलब्धता के साथ।',
    'services.gst': 'GST-मुक्त',
    'services.straw':
      'स्ट्रॉ रीपर — अवशेष प्रबंधन के लिए अनुरोध पर उपलब्ध; दाम विलेज क्लस्टर अनुसार तय।',

    'modules.title': '11 कोर फंक्शनल मॉड्यूल',
    'modules.subtitle':
      'पहली इनबाउंड कॉल से लेकर आख़िरी खाता सेटलमेंट तक — सब कुछ धरती पर चलता है।',

    'app.title': 'किसान ऐप अनुभव',
    'app.subtitle': 'किसान अपने फ़ोन पर जो देखता है — उसकी ही भाषा में।',

    'controller.title': 'कंट्रोलर डैशबोर्ड और नज़दीकी स्मार्ट-बैचिंग',
    'controller.subtitle': 'कॉलबैक, आवंटन और डीज़ल बचाने वाले बैच सुझाव — एक स्क्रीन पर।',

    'fleet.title': 'फ्लीट हेल्थ और स्पेयर',
    'fleet.subtitle': '30-सेकंड जज डेमो: ब्रेकडाउन से रीअसाइनमेंट तक।',
    'fleet.alertReady': 'अलर्ट हिंदी में भेजा गया',

    'advisory.title': 'मौसम और सरकारी सलाह',
    'advisory.subtitle': 'गाँव-स्तर के मौसम अलर्ट के साथ लाइव सरकारी घोषणाएँ।',

    'analytics.title': 'मालिक यूनिट इकोनॉमिक्स',
    'analytics.subtitle': 'प्रति मशीन नेट मुनाफ़ा, खाता बकाया और सब्सिडी ट्रैकिंग — एक नज़र में।',

    'footer.tagline': 'खेती मशीन किराये की डिजिटल रीढ़।',
    'footer.note':
      'धरती एग्री रेंटल्स — इंदौर के 40 खेती गाँवों के लिए बना। कृषि मशीन किराये पर कोई GST नहीं।',
  },
}

const LangContext = createContext(null)

export function LangProvider({ children }) {
  const [lang, setLang] = useState('en')

  const t = useCallback(
    (key) => dict[lang][key] ?? dict.en[key] ?? key,
    [lang],
  )

  const toggle = useCallback(() => {
    setLang((prev) => (prev === 'en' ? 'hi' : 'en'))
  }, [])

  const value = useMemo(() => ({ lang, setLang, toggle, t }), [lang, toggle, t])

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used within a LangProvider')
  return ctx
}
