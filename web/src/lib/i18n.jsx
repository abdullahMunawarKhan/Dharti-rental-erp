import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

/**
 * Lightweight bilingual dictionary. The EN / हिंदी toggle swaps the key
 * marketing + interaction labels between English and Hindi. Technical
 * terminology from the spec (Smart Batching, khata, outbox, etc.) stays
 * consistent in both languages.
 *
 * `t(key, vars?)` supports `{name}` interpolation, e.g.
 *   t('dash.greeting.subtitle', { villages: 40, farmers: '1,200' })
 * The chosen language persists in localStorage so a reload keeps it.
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
    'nav.dashboard': 'Dashboard',
    'nav.financials': 'Financials',
    'nav.fleetHealth': 'Fleet Health',
    'nav.reports': 'Reports',
    'nav.dispatchBoard': 'Dispatch Board',
    'nav.bookings': 'Bookings',
    'nav.farmers': 'Farmers',
    'nav.smallTools': 'Small Tools',
    'nav.jobLogs': 'Job Logs',
    'nav.outbox': 'Outbox & Alerts',
    'nav.goDashboard': 'Go to Dashboard',
    'nav.login': 'Login',
    'brand.aria': 'Dharti Agri Rentals home',
    'brand.sub': 'Indore • 40 Villages',

    'console.owner': 'Owner Console',
    'console.dispatch': 'Dispatch Console',
    'console.cluster': '40 villages · Indore cluster',
    'console.backToLanding': 'Back to landing page',
    'console.signOut': 'Sign Out',
    'console.closeMenu': 'Close menu',
    'console.openMenu': 'Open menu',
    'console.notifications': 'Notifications',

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
    'status.active': 'Active',
    'status.paid': 'Paid',
    'status.inProgress': 'In Progress',
    'status.scheduled': 'Scheduled',
    'status.assigned': 'Assigned',
    'status.sent': 'Sent',
    'status.resolved': 'Resolved',
    'status.ok': 'OK',
    'status.underRepair': 'Under Repair',
    'status.breakdown': 'Breakdown',
    'status.overdue': 'Overdue',
    'status.unpaid': 'Unpaid',
    'status.failed': 'Failed',
    'status.late': 'Late',
    'status.damaged': 'Damaged',
    'status.pending': 'Pending',
    'status.queued': 'Queued',
    'status.due': 'Due',
    'status.partial': 'Partial',
    'status.reorder': 'Reorder',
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
    'common.polling': 'Polling',
    'common.refresh': 'Refresh',
    'common.today': 'Today',
    'common.week': 'This Week',
    'common.month': 'This Month',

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

    // ---------------------------------------------------------------- dashboard
    'dash.greeting': 'Namaste, {name}',
    'dash.subtitle':
      '{role} · {villages} villages · {farmers} farmers served across the Indore cluster.',
    'dash.error': 'Could not reach the Dharti backend. Mock data is unavailable for this route.',
    'dash.kpi.todayBookings': "Today's Bookings",
    'dash.kpi.missedCalls': 'Missed Calls',
    'dash.kpi.recovered': 'Recovered',
    'dash.revenue': 'Revenue',
    'dash.revenue.sub': 'Live billing across all machines',
    'dash.netProfit': 'Net Profit',
    'dash.netProfit.sub': 'After diesel, repairs & spares',
    'dash.margin': '{pct}% margin',
    'dash.perMachine': 'Net Profit per Machine',
    'dash.perMachine.sub': 'Revenue minus diesel, repairs and spares — this month',
    'dash.khata': 'Village Khata Dues',
    'dash.khata.sub': 'Credit-book balances by village cluster',
    'dash.khata.empty': 'No pending khata dues.',
    'dash.khata.meta': '{farmers} farmers · {days}d',
    'dash.emis': 'Machine EMIs',
    'dash.emis.sub': 'Loan schedule & payment status',
    'dash.emis.empty': 'No active machine EMIs.',
    'dash.emis.due': 'Due {date}',
    'dash.subsidy.title': '{percent}% Harvester Subsidy',
    'dash.subsidy.sanctioned': '{percent}% sanctioned',
    'dash.subsidy.ofCost': 'of {amount} machine cost',
    'dash.subsidy.ofCostOnly': 'of machine cost',

    // -------------------------------------------------------------- col (table)
    'col.machine': 'Machine',
    'col.type': 'Type',
    'col.hours': 'Hours',
    'col.revenue': 'Revenue',
    'col.diesel': 'Diesel',
    'col.repairs': 'Repairs',
    'col.spares': 'Spares',
    'col.net': 'Net',
    'col.invoice': 'Invoice',
    'col.farmer': 'Farmer',
    'col.village': 'Village',
    'col.service': 'Service',
    'col.basis': 'Basis',
    'col.mode': 'Mode',
    'col.amount': 'Amount',
    'col.status': 'Status',
    'col.date': 'Date',
    'col.operator': 'Operator',
    'col.shift': 'Shift',
    'col.jobs': 'Jobs',
    'col.ratePerJob': 'Rate / job',
    'col.overtime': 'Overtime',
    'col.netPay': 'Net Pay',
    'col.serviceAt': 'Service at (hrs)',
    'col.current': 'Current (hrs)',
    'col.usage': 'Usage',
    'col.part': 'Part',
    'col.stock': 'Stock',
    'col.min': 'Min',
    'col.expected': 'Expected',
    'col.actual': 'Actual',
    'col.variance': 'Variance',
    'col.jobsShort': 'Jobs',
    'col.breakdowns': 'Breakdowns',
    'col.uptime': 'Uptime',
    'col.utilisation': 'Utilisation',

    // ------------------------------------------------------------ request intake
    'intake.title': 'Request Intake',
    'intake.subtitle': 'Enter, upload or scan a request — it lands in the live queue instantly',
    'intake.mode.manual': 'Manual',
    'intake.mode.upload': 'Upload',
    'intake.mode.scan': 'Scan',
    'intake.service': 'Service',
    'intake.preferredDate': 'Preferred date',
    'intake.farmerPhone': 'Farmer phone',
    'intake.phonePlaceholder': '10-digit mobile',
    'intake.farmerName': 'Farmer name (new numbers only)',
    'intake.optional': 'Optional',
    'intake.attach': 'Attach photo / voice note',
    'intake.scanFile': 'Scanned slip (photo or PDF)',
    'intake.notes': 'Notes',
    'intake.notesPlaceholder': 'What the farmer asked for',
    'intake.add': 'Add request',
    'intake.upload': 'Upload request',
    'intake.scan': 'Scan request',
    'intake.latest': 'Latest requests',
    'intake.empty': 'No requests yet',
    'intake.emptyHint': 'Create one above — it will show up here live.',
    'intake.unnamed': 'Unnamed farmer',
    'intake.file': 'file',
    'intake.needFile': 'Choose a photo or scanned slip first.',
    'intake.needPhone': 'Enter the farmer’s 10-digit phone number.',
    'intake.ok': 'Request queued — it is live on the dashboard now.',
    'intake.fail': 'Could not create the request.',
    'intake.refreshAria': 'Refresh requests',

    'svc.rotavator': 'Tractor + Rotavator',
    'svc.seed_drill': 'Seed Drill',
    'svc.harvester': 'Combine Harvester',
    'svc.straw_reaper': 'Straw Reaper',
    'svc.small_tool': 'Small Tools',

    // --------------------------------------------------------------- financials
    'fin.title': 'Financials',
    'fin.subtitle': 'Invoices, cash & UPI collection, GST-exempt bills and operator payroll.',
    'fin.error': 'Could not reach the Dharti backend.',
    'fin.export': 'Export',
    'fin.gstExempt': 'GST-exempt',
    'fin.kpi.invoiced': 'Invoiced',
    'fin.kpi.collected': 'Collected',
    'fin.kpi.outstanding': 'Outstanding',
    'fin.kpi.payroll': 'Operator Payroll',
    'fin.modes.title': 'Cash / UPI / Khata Split',
    'fin.modes.sub': 'Collection by payment mode this month',
    'fin.bills': '{count} bills',
    'fin.invoices.title': 'Invoices',
    'fin.invoices.sub': 'All bills are GST-exempt (farm machinery hire)',
    'fin.payroll.title': 'Operator Payroll',
    'fin.payroll.sub': 'Managed for the fixed operator team',

    // ------------------------------------------------------------- fleet health
    'fh.title': 'Fleet Health & Spares',
    'fh.subtitle': 'Breakdown queue, service scheduling, spares stock and diesel anomalies — one screen.',
    'fh.error': 'Could not reach the Dharti backend.',
    'fh.refresh': 'Refresh telemetry',
    'fh.kpi.openBreakdowns': 'Open Breakdowns',
    'fh.kpi.serviceOverdue': 'Service Overdue',
    'fh.kpi.sparesToReorder': 'Spares to Reorder',
    'fh.kpi.dieselAlerts': 'Diesel Alerts',
    'fh.belt.title': '{part} is out of stock (0 left)',
    'fh.belt.sub': 'Combine Harvester #1 is down on a snapped belt — raise a purchase order with the Indore supplier.',
    'fh.raisePo': 'Raise purchase order',
    'fh.queue.title': 'Breakdowns Queue',
    'fh.queue.sub': 'Reported by operators — reassign queued farmers to a healthy machine',
    'fh.open': '{count} open',
    'fh.priority': '{level} priority',
    'prio.high': 'high',
    'prio.medium': 'medium',
    'prio.low': 'low',
    'fh.queuedFarmers': '{count} farmers queued',
    'fh.reassign': 'Reassign',
    'fh.resolved': 'Resolved',
    'fh.bulk.title': 'Reassign {from} → {to}',
    'fh.bulk.sub': '{count} queued farmers will be moved and notified in Hindi via the outbox.',
    'fh.bulk.btn': 'Reassign farmers',
    'fh.bulk.done': 'Done — {count} farmers notified via WhatsApp/SMS outbox. Reload-ready.',
    'fh.reassigned': 'Reassigned',
    'fh.serviceDue.title': 'Service Due',
    'fh.serviceDue.sub': 'Hour-meter based preventive maintenance',
    'fh.hoursOverdue': '{count} hrs overdue',
    'fh.spares.title': 'Spares Stock',
    'fh.spares.sub': 'Warehouse levels vs. reorder point',
    'fh.diesel.title': 'Diesel Anomalies',
    'fh.diesel.sub': 'Actual vs. expected consumption per machine',
    'fh.dieselImpact': 'Estimated diesel cost impact:',
    'fh.perAnomaly': '/ anomaly',

    // ------------------------------------------------------------------ reports
    'rep.title': 'Reports',
    'rep.subtitle': 'Daily, weekly and seasonal summaries. Generated {at}.',
    'rep.error': 'Could not reach the Dharti backend.',
    'rep.copy': 'Copy summary',
    'rep.copied': 'Copied',
    'rep.share': 'Share',
    'rep.copiedBanner': 'Summary copied to clipboard.',
    'rep.today.title': 'Today',
    'rep.today.sub': 'Live daily summary — shareable via WhatsApp/SMS',
    'rep.weekly.title': 'Weekly Revenue',
    'rep.weekly.sub': 'Last 7 days',
    'rep.thisWeek': 'This week',
    'rep.seasonal.title': 'Seasonal Share',
    'rep.seasonal.sub': 'Monsoon vs. Winter',
    'rep.village.title': 'Village Share',
    'rep.village.sub': 'Revenue contribution by cluster',
    'rep.highlights.title': 'Highlights',
    'rep.highlights.sub': 'Auto-generated talking points',
    'rep.aiSummary': 'AI summary',
    'rep.sharePreview.title': 'Share Preview',
    'rep.sharePreview.sub': 'What the owner forwards to investors',
    'rep.dailySummary': 'Daily summary',
    'rep.autoGenerated': 'Auto-generated from live job logs & invoices.',
    'rep.revenueSuffix': '{amount} revenue',
    'rep.shareText':
      'Dharti Agri — Daily summary ({date}): Revenue {revenue} · {jobs} jobs · Uptime {uptime}% · Utilisation {utilisation}%.',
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
    'nav.dashboard': 'डैशबोर्ड',
    'nav.financials': 'वित्त',
    'nav.fleetHealth': 'फ्लीट हेल्थ',
    'nav.reports': 'रिपोर्ट्स',
    'nav.dispatchBoard': 'डिस्पैच बोर्ड',
    'nav.bookings': 'बुकिंग',
    'nav.farmers': 'किसान',
    'nav.smallTools': 'छोटे उपकरण',
    'nav.jobLogs': 'जॉब लॉग',
    'nav.outbox': 'आउटबॉक्स और अलर्ट',
    'nav.goDashboard': 'डैशबोर्ड पर जाएँ',
    'nav.login': 'लॉग इन',
    'brand.aria': 'धरती एग्री रेंटल्स होम',
    'brand.sub': 'इंदौर • 40 गाँव',

    'console.owner': 'मालिक कंसोल',
    'console.dispatch': 'डिस्पैच कंसोल',
    'console.cluster': '40 गाँव · इंदौर क्लस्टर',
    'console.backToLanding': 'लैंडिंग पेज पर वापस',
    'console.signOut': 'साइन आउट',
    'console.closeMenu': 'मेन्यू बंद करें',
    'console.openMenu': 'मेन्यू खोलें',
    'console.notifications': 'सूचनाएँ',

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
    'status.active': 'सक्रिय',
    'status.paid': 'भुगतान हुआ',
    'status.inProgress': 'प्रगति में',
    'status.scheduled': 'निर्धारित',
    'status.assigned': 'सौंपा गया',
    'status.sent': 'भेजा गया',
    'status.resolved': 'हल हुआ',
    'status.ok': 'ठीक',
    'status.underRepair': 'मरम्मत में',
    'status.breakdown': 'खराबी',
    'status.overdue': 'समय बीता',
    'status.unpaid': 'अदत्त',
    'status.failed': 'विफल',
    'status.late': 'देर',
    'status.damaged': 'क्षतिग्रस्त',
    'status.pending': 'बाकी',
    'status.queued': 'कतार में',
    'status.due': 'देय',
    'status.partial': 'आंशिक',
    'status.reorder': 'पुनः मँगाएँ',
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
    'common.polling': 'पोलिंग',
    'common.refresh': 'रिफ्रेश',
    'common.today': 'आज',
    'common.week': 'इस हफ़्ते',
    'common.month': 'इस महीने',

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

    // ---------------------------------------------------------------- dashboard
    'dash.greeting': 'नमस्ते, {name}',
    'dash.subtitle':
      '{role} · {villages} गाँव · इंदौर क्लस्टर के {farmers} किसान।',
    'dash.error': 'धरती बैकएंड से संपर्क नहीं हुआ। इस रूट पर मॉक डेटा उपलब्ध नहीं है।',
    'dash.kpi.todayBookings': 'आज की बुकिंग',
    'dash.kpi.missedCalls': 'छूटी कॉल',
    'dash.kpi.recovered': 'रिकवर हुईं',
    'dash.revenue': 'आय',
    'dash.revenue.sub': 'सभी मशीनों की लाइव बिलिंग',
    'dash.netProfit': 'शुद्ध मुनाफ़ा',
    'dash.netProfit.sub': 'डीज़ल, मरम्मत और स्पेयर के बाद',
    'dash.margin': '{pct}% मार्जिन',
    'dash.perMachine': 'प्रति मशीन शुद्ध मुनाफ़ा',
    'dash.perMachine.sub': 'आय में से डीज़ल, मरम्मत और स्पेयर घटाकर — इस महीने',
    'dash.khata': 'गाँव खाता बकाया',
    'dash.khata.sub': 'विलेज क्लस्टर अनुसार उधार बुक शेष',
    'dash.khata.empty': 'कोई बकाया खाता नहीं।',
    'dash.khata.meta': '{farmers} किसान · {days} दिन',
    'dash.emis': 'मशीन ईएमआई',
    'dash.emis.sub': 'लोन शेड्यूल और भुगतान स्थिति',
    'dash.emis.empty': 'कोई सक्रिय मशीन ईएमआई नहीं।',
    'dash.emis.due': 'देय {date}',
    'dash.subsidy.title': '{percent}% हार्वेस्टर सब्सिडी',
    'dash.subsidy.sanctioned': '{percent}% स्वीकृत',
    'dash.subsidy.ofCost': 'मशीन लागत {amount} का',
    'dash.subsidy.ofCostOnly': 'मशीन लागत का',

    // -------------------------------------------------------------- col (table)
    'col.machine': 'मशीन',
    'col.type': 'प्रकार',
    'col.hours': 'घंटे',
    'col.revenue': 'आय',
    'col.diesel': 'डीज़ल',
    'col.repairs': 'मरम्मत',
    'col.spares': 'स्पेयर',
    'col.net': 'शुद्ध',
    'col.invoice': 'चालान',
    'col.farmer': 'किसान',
    'col.village': 'गाँव',
    'col.service': 'सेवा',
    'col.basis': 'आधार',
    'col.mode': 'माध्यम',
    'col.amount': 'राशि',
    'col.status': 'स्थिति',
    'col.date': 'तारीख',
    'col.operator': 'ऑपरेटर',
    'col.shift': 'शिफ़्ट',
    'col.jobs': 'जॉब',
    'col.ratePerJob': 'दर / जॉब',
    'col.overtime': 'ओवरटाइम',
    'col.netPay': 'शुद्ध वेतन',
    'col.serviceAt': 'सर्विस पर (घंटे)',
    'col.current': 'वर्तमान (घंटे)',
    'col.usage': 'उपयोग',
    'col.part': 'पुर्ज़ा',
    'col.stock': 'भंडार',
    'col.min': 'न्यूनतम',
    'col.expected': 'अपेक्षित',
    'col.actual': 'वास्तविक',
    'col.variance': 'अंतर',
    'col.jobsShort': 'जॉब',
    'col.breakdowns': 'खराबी',
    'col.uptime': 'अपटाइम',
    'col.utilisation': 'उपयोगिता',

    // ------------------------------------------------------------ request intake
    'intake.title': 'रिक्वेस्ट इनटेक',
    'intake.subtitle': 'रिक्वेस्ट दर्ज करें, अपलोड करें या स्कैन करें — तुरंत लाइव कतार में',
    'intake.mode.manual': 'मैनुअल',
    'intake.mode.upload': 'अपलोड',
    'intake.mode.scan': 'स्कैन',
    'intake.service': 'सेवा',
    'intake.preferredDate': 'पसंदीदा तारीख',
    'intake.farmerPhone': 'किसान का फ़ोन',
    'intake.phonePlaceholder': '10 अंकों का मोबाइल',
    'intake.farmerName': 'किसान का नाम (सिर्फ़ नए नंबर)',
    'intake.optional': 'वैकल्पिक',
    'intake.attach': 'फ़ोटो / वॉइस नोट संलग्न करें',
    'intake.scanFile': 'स्कैन की गई पर्ची (फ़ोटो या PDF)',
    'intake.notes': 'नोट्स',
    'intake.notesPlaceholder': 'किसान ने क्या माँगा',
    'intake.add': 'रिक्वेस्ट जोड़ें',
    'intake.upload': 'रिक्वेस्ट अपलोड करें',
    'intake.scan': 'रिक्वेस्ट स्कैन करें',
    'intake.latest': 'नवीनतम रिक्वेस्ट',
    'intake.empty': 'अभी कोई रिक्वेस्ट नहीं',
    'intake.emptyHint': 'ऊपर एक बनाएं — यह यहाँ लाइव दिखेगी।',
    'intake.unnamed': 'बिना नाम का किसान',
    'intake.file': 'फ़ाइल',
    'intake.needFile': 'पहले कोई फ़ोटो या स्कैन की पर्ची चुनें।',
    'intake.needPhone': 'किसान का 10 अंकों का फ़ोन नंबर डालें।',
    'intake.ok': 'रिक्वेस्ट कतार में — अब यह डैशबोर्ड पर लाइव है।',
    'intake.fail': 'रिक्वेस्ट नहीं बन सकी।',
    'intake.refreshAria': 'रिक्वेस्ट रिफ्रेश करें',

    'svc.rotavator': 'ट्रैक्टर + रोटावेटर',
    'svc.seed_drill': 'सीड ड्रिल',
    'svc.harvester': 'कंबाइन हार्वेस्टर',
    'svc.straw_reaper': 'स्ट्रॉ रीपर',
    'svc.small_tool': 'छोटे उपकरण',

    // --------------------------------------------------------------- financials
    'fin.title': 'वित्त',
    'fin.subtitle': 'चालान, नकद और UPI वसूली, GST-मुक्त बिल और ऑपरेटर वेतन।',
    'fin.error': 'धरती बैकएंड से संपर्क नहीं हुआ।',
    'fin.export': 'निर्यात',
    'fin.gstExempt': 'GST-मुक्त',
    'fin.kpi.invoiced': 'चालानित',
    'fin.kpi.collected': 'वसूला',
    'fin.kpi.outstanding': 'बकाया',
    'fin.kpi.payroll': 'ऑपरेटर वेतन',
    'fin.modes.title': 'नकद / UPI / खाता विभाजन',
    'fin.modes.sub': 'इस महीने भुगतान माध्यम अनुसार वसूली',
    'fin.bills': '{count} बिल',
    'fin.invoices.title': 'चालान',
    'fin.invoices.sub': 'सभी बिल GST-मुक्त हैं (कृषि मशीन किराया)',
    'fin.payroll.title': 'ऑपरेटर वेतन',
    'fin.payroll.sub': 'फिक्स ऑपरेटर टीम के लिए प्रबंधित',

    // ------------------------------------------------------------- fleet health
    'fh.title': 'फ्लीट हेल्थ और स्पेयर',
    'fh.subtitle': 'ब्रेकडाउन कतार, सर्विस शेड्यूल, स्पेयर स्टॉक और डीज़ल विसंगतियाँ — एक स्क्रीन पर।',
    'fh.error': 'धरती बैकएंड से संपर्क नहीं हुआ।',
    'fh.refresh': 'टेलीमेट्री रिफ्रेश करें',
    'fh.kpi.openBreakdowns': 'खुली खराबी',
    'fh.kpi.serviceOverdue': 'सर्विस बकाया',
    'fh.kpi.sparesToReorder': 'पुनः मँगाने योग्य स्पेयर',
    'fh.kpi.dieselAlerts': 'डीज़ल अलर्ट',
    'fh.belt.title': '{part} का स्टॉक ख़त्म (0 बचा)',
    'fh.belt.sub': 'कंबाइन हार्वेस्टर #1 टूटी बेल्ट से बंद है — इंदौर सप्लायर से परचेज़ ऑर्डर उठाएँ।',
    'fh.raisePo': 'परचेज़ ऑर्डर उठाएँ',
    'fh.queue.title': 'खराबी कतार',
    'fh.queue.sub': 'ऑपरेटरों द्वारा रिपोर्ट — कतार में किसानों को स्वस्थ मशीन पर भेजें',
    'fh.open': '{count} खुली',
    'fh.priority': '{level} प्राथमिकता',
    'prio.high': 'उच्च',
    'prio.medium': 'मध्यम',
    'prio.low': 'निम्न',
    'fh.queuedFarmers': '{count} किसान कतार में',
    'fh.reassign': 'पुनः असाइन',
    'fh.resolved': 'हल हुआ',
    'fh.bulk.title': '{from} → {to} पुनः असाइन करें',
    'fh.bulk.sub': '{count} कतार में किसान स्थानांतरित होंगे और आउटबॉक्स से हिंदी में सूचित होंगे।',
    'fh.bulk.btn': 'किसानों को पुनः असाइन करें',
    'fh.bulk.done': 'हो गया — {count} किसान WhatsApp/SMS आउटबॉक्स से सूचित।',
    'fh.reassigned': 'पुनः असाइन हुआ',
    'fh.serviceDue.title': 'सर्विस बकाया',
    'fh.serviceDue.sub': 'आवर-मीटर आधारित निवारक रखरखाव',
    'fh.hoursOverdue': '{count} घंटे विलंब',
    'fh.spares.title': 'स्पेयर स्टॉक',
    'fh.spares.sub': 'वेयरहाउस स्तर बनाम रीऑर्डर बिंदु',
    'fh.diesel.title': 'डीज़ल विसंगतियाँ',
    'fh.diesel.sub': 'प्रति मशीन वास्तविक बनाम अपेक्षित खपत',
    'fh.dieselImpact': 'अनुमानित डीज़ल लागत प्रभाव:',
    'fh.perAnomaly': '/ विसंगति',

    // ------------------------------------------------------------------ reports
    'rep.title': 'रिपोर्ट्स',
    'rep.subtitle': 'दैनिक, साप्ताहिक और मौसमी सारांश। {at} को बनाया गया।',
    'rep.error': 'धरती बैकएंड से संपर्क नहीं हुआ।',
    'rep.copy': 'सारांश कॉपी करें',
    'rep.copied': 'कॉपी हुआ',
    'rep.share': 'साझा करें',
    'rep.copiedBanner': 'सारांश क्लिपबोर्ड पर कॉपी हुआ।',
    'rep.today.title': 'आज',
    'rep.today.sub': 'लाइव दैनिक सारांश — WhatsApp/SMS से साझा करने योग्य',
    'rep.weekly.title': 'साप्ताहिक आय',
    'rep.weekly.sub': 'पिछले 7 दिन',
    'rep.thisWeek': 'इस हफ़्ते',
    'rep.seasonal.title': 'मौसमी हिस्सा',
    'rep.seasonal.sub': 'मानसून बनाम सर्दी',
    'rep.village.title': 'गाँव हिस्सा',
    'rep.village.sub': 'क्लस्टर अनुसार आय योगदान',
    'rep.highlights.title': 'मुख्य बातें',
    'rep.highlights.sub': 'स्वतः बने चर्चा-बिंदु',
    'rep.aiSummary': 'AI सारांश',
    'rep.sharePreview.title': 'शेयर पूर्वावलोकन',
    'rep.sharePreview.sub': 'मालिक निवेशकों को जो भेजता है',
    'rep.dailySummary': 'दैनिक सारांश',
    'rep.autoGenerated': 'लाइव जॉब लॉग और चालान से स्वतः बना।',
    'rep.revenueSuffix': '{amount} आय',
    'rep.shareText':
      'धरती एग्री — दैनिक सारांश ({date}): आय {revenue} · {jobs} जॉब · अपटाइम {uptime}% · उपयोगिता {utilisation}%।',
  },
}

const LangContext = createContext(null)

const LANG_KEY = 'dharti.lang'
const LANGS = ['en', 'hi']

function readLang() {
  try {
    const stored = localStorage.getItem(LANG_KEY)
    return LANGS.includes(stored) ? stored : 'en'
  } catch {
    return 'en'
  }
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(readLang)

  // Persist the choice and reflect it on <html lang> so a reload keeps it.
  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      /* storage unavailable (private mode) — fall back to in-memory only */
    }
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((next) => {
    setLangState(LANGS.includes(next) ? next : 'en')
  }, [])

  const toggle = useCallback(() => {
    setLangState((prev) => (prev === 'en' ? 'hi' : 'en'))
  }, [])

  const t = useCallback(
    (key, vars) => {
      const raw = dict[lang][key] ?? dict.en[key] ?? key
      if (!vars) return raw
      return raw.replace(/\{(\w+)\}/g, (match, name) => (vars[name] ?? match))
    },
    [lang],
  )

  const value = useMemo(() => ({ lang, setLang, toggle, t }), [lang, setLang, toggle, t])

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used within a LangProvider')
  return ctx
}
