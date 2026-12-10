(function (root) {
  'use strict';

  const DISTRICT_INFO = {
    'Patna': { sla: 'Same Day / 1 Day', hqPins: ['800001','800002','800003','800004','800005','800006','800007','800008','800009','800010','800011','800012','800013','800014','800016','800020','800023','800024','800025','800026','800027'], zone: 'HQ Hub' },
    'Vaishali (HQ: Hajipur)': { sla: 'Same Day / 1 Day', hqPins: ['844101','844102'], zone: 'HQ Hub' },
    'Saran (HQ: Chhapra)': { sla: '1 Day', hqPins: ['841301','841302'], zone: 'Regional Hub' },
    'Nalanda (HQ: Bihar Sharif)': { sla: '1 Day', hqPins: ['803101','803118'], zone: 'Regional Hub' },
    'Jehanabad': { sla: '1 Day', hqPins: ['804408'], zone: 'Regional Hub' },
    'Arwal': { sla: '1 Day', hqPins: ['804401'], zone: 'Regional Hub' },
    'Bhojpur (HQ: Ara)': { sla: '1 Day', hqPins: ['802301','802302'], zone: 'Regional Hub' },
    'Buxar': { sla: '1–2 Days', hqPins: ['802101','802103'], zone: 'Regional Hub' },
    'Gaya': { sla: '1–2 Days', hqPins: ['823001','823002','823003'], zone: 'Major Hub' },
    'Nawada': { sla: '1–2 Days', hqPins: ['805110','805111'], zone: 'Regional Hub' },
    'Aurangabad': { sla: '1–2 Days', hqPins: ['824101'], zone: 'Regional Hub' },
    'Muzaffarpur': { sla: '1–2 Days', hqPins: ['842001','842002','842003'], zone: 'Major Hub' },
    'Samastipur': { sla: '1–2 Days', hqPins: ['848101','848102'], zone: 'Regional Hub' },
    'Begusarai': { sla: '1–2 Days', hqPins: ['851101','851117'], zone: 'Major Hub' },
    'Darbhanga': { sla: '1–2 Days', hqPins: ['846001','846004','846005'], zone: 'Major Hub' },
    'Sheikhpura': { sla: '1–2 Days', hqPins: ['811105'], zone: 'Regional Hub' },
    'Lakhisarai': { sla: '1–2 Days', hqPins: ['811311'], zone: 'Regional Hub' },
    'Munger': { sla: '1–2 Days', hqPins: ['811201','811202'], zone: 'Regional Hub' },
    'Khagaria': { sla: '1–2 Days', hqPins: ['851204','851205'], zone: 'Regional Hub' },
    'Siwan': { sla: '1–2 Days', hqPins: ['841226'], zone: 'Regional Hub' },
    'Gopalganj': { sla: '2 Days', hqPins: ['841428'], zone: 'Regional Hub' },
    'East Champaran (HQ: Motihari)': { sla: '2 Days', hqPins: ['845401'], zone: 'Regional Hub' },
    'West Champaran (HQ: Bettiah)': { sla: '2–3 Days', hqPins: ['845438','845105'], zone: 'Outer Hub' },
    'Sitamarhi': { sla: '2 Days', hqPins: ['843301','843302'], zone: 'Regional Hub' },
    'Sheohar': { sla: '2 Days', hqPins: ['843329'], zone: 'Outer Hub' },
    'Madhubani': { sla: '2 Days', hqPins: ['847211','847212'], zone: 'Regional Hub' },
    'Rohtas (HQ: Sasaram)': { sla: '2 Days', hqPins: ['821115','821305'], zone: 'Regional Hub' },
    'Kaimur (HQ: Bhabua)': { sla: '2–3 Days', hqPins: ['821101','821109'], zone: 'Outer Hub' },
    'Jamui': { sla: '2 Days', hqPins: ['811307'], zone: 'Outer Hub' },
    'Bhagalpur': { sla: '2 Days', hqPins: ['812001','812002','812003'], zone: 'Major Hub' },
    'Banka': { sla: '2–3 Days', hqPins: ['813102'], zone: 'Outer Hub' },
    'Saharsa': { sla: '2 Days', hqPins: ['852201'], zone: 'Regional Hub' },
    'Madhepura': { sla: '2–3 Days', hqPins: ['852113'], zone: 'Outer Hub' },
    'Supaul': { sla: '2–3 Days', hqPins: ['852131'], zone: 'Outer Hub' },
    'Purnea': { sla: '2–3 Days', hqPins: ['854301','854302'], zone: 'Major Hub' },
    'Katihar': { sla: '2–3 Days', hqPins: ['854105','854106'], zone: 'Regional Hub' },
    'Araria': { sla: '2–3 Days', hqPins: ['854311','854318'], zone: 'Outer Hub' },
    'Kishanganj': { sla: '2–3 Days', hqPins: ['855107','855108'], zone: 'Outer Hub' }
  };

  // Accurate 3-digit PIN prefix -> primary Bihar district (and 6-digit overrides for shared prefixes)
  const PREFIX3_MAP = {
    '800': 'Patna',
    '801': 'Patna',
    '802': 'Bhojpur (HQ: Ara)',
    '803': 'Nalanda (HQ: Bihar Sharif)',
    '804': 'Jehanabad',
    '805': 'Nawada',
    '811': 'Munger',
    '812': 'Bhagalpur',
    '813': 'Banka',
    '821': 'Rohtas (HQ: Sasaram)',
    '823': 'Gaya',
    '824': 'Aurangabad',
    '841': 'Saran (HQ: Chhapra)',
    '842': 'Muzaffarpur',
    '843': 'Sitamarhi',
    '844': 'Vaishali (HQ: Hajipur)',
    '845': 'East Champaran (HQ: Motihari)',
    '846': 'Darbhanga',
    '847': 'Madhubani',
    '848': 'Samastipur',
    '851': 'Begusarai',
    '852': 'Saharsa',
    '854': 'Purnea',
    '855': 'Kishanganj'
  };

  function resolveSharedPrefixDistrict(pin) {
    const p3 = pin.slice(0, 3);
    const num = Number(pin);
    if (p3 === '802') {
      return (num >= 802101 && num <= 802135) ? 'Buxar' : 'Bhojpur (HQ: Ara)';
    }
    if (p3 === '803') {
      return (num >= 803201 && num <= 803307) ? 'Patna' : 'Nalanda (HQ: Bihar Sharif)';
    }
    if (p3 === '804') {
      return (num >= 804401 && num <= 804405) || num === 804426 ? 'Arwal' : 'Jehanabad';
    }
    if (p3 === '811') {
      if (num >= 811101 && num <= 811107) return 'Sheikhpura';
      if (num >= 811301 && num <= 811308) return 'Jamui';
      if (num >= 811309 && num <= 811317) return 'Lakhisarai';
      return 'Munger';
    }
    if (p3 === '813') {
      return (num >= 813201 && num <= 813222) ? 'Bhagalpur' : 'Banka';
    }
    if (p3 === '821') {
      return (num >= 821101 && num <= 821111) ? 'Kaimur (HQ: Bhabua)' : 'Rohtas (HQ: Sasaram)';
    }
    if (p3 === '841') {
      if (num >= 841226 && num <= 841245) return 'Siwan';
      if (num >= 841405 && num <= 841443) return 'Gopalganj';
      return 'Saran (HQ: Chhapra)';
    }
    if (p3 === '843') {
      if (num >= 843101 && num <= 843130) return 'Muzaffarpur';
      if (num === 843329 || (num >= 843325 && num <= 843334)) return 'Sheohar';
      return 'Sitamarhi';
    }
    if (p3 === '845') {
      return (num >= 845438 || (num >= 845101 && num <= 845106) || (num >= 845306 && num <= 845307))
        ? 'West Champaran (HQ: Bettiah)'
        : 'East Champaran (HQ: Motihari)';
    }
    if (p3 === '847') {
      return (num >= 847101 && num <= 847131) ? 'Darbhanga' : 'Madhubani';
    }
    if (p3 === '851') {
      return (num >= 851201 && num <= 851219) ? 'Khagaria' : 'Begusarai';
    }
    if (p3 === '852') {
      if (num >= 852113 && num <= 852128) return 'Madhepura';
      if (num >= 852129 && num <= 852220 && num !== 852201) return 'Supaul';
      return 'Saharsa';
    }
    if (p3 === '854') {
      if (num >= 854101 && num <= 854118) return 'Katihar';
      if (num >= 854311 && num <= 854334) return 'Araria';
      return 'Purnea';
    }
    return PREFIX3_MAP[p3] || null;
  }

  function lookupBiharPincode(rawPin) {
    const pin = String(rawPin || '').replace(/\s+/g, '').trim();
    if (!/^[0-9]{6}$/.test(pin)) {
      return { valid: false, serviceable: false, message: 'Enter a valid 6-digit PIN code (e.g. 800001, 844101, 823001).' };
    }
    const district = resolveSharedPrefixDistrict(pin);
    if (!district) {
      return {
        valid: true,
        serviceable: false,
        pincode: pin,
        message: `PIN ${pin} is outside Bihar direct road network (800xxx–855xxx). Call Dispatch Desk +91 8709167077 for custom inter-state quote.`
      };
    }
    const info = DISTRICT_INFO[district] || { sla: '1–2 Days', hqPins: [], zone: 'Regional Hub' };
    const isHqCity = info.hqPins.includes(pin);
    const odaSuggested = !isHqCity && (info.zone === 'Outer Hub' || Number(pin.slice(3)) >= 115);

    return {
      valid: true,
      serviceable: true,
      pincode: pin,
      district,
      estDelivery: info.sla,
      zone: isHqCity ? `${info.zone} (City Center)` : (odaSuggested ? 'Off-Hub / Rural PIN (ODA Applicable)' : `${info.zone} Coverage`),
      odaSuggested,
      message: `Serviceable: ${district} • Est. Transit: ${info.sla}${odaSuggested ? ' • Remote PIN — ODA (+₹800) recommended' : ' • Standard Hub Delivery (No ODA)'}`
    };
  }

  function getDistrictEstimate(district) {
    return DISTRICT_INFO[district] || { sla: '1–2 Days', hqPins: [], zone: 'Regional Hub' };
  }

  root.SblPincodeService = { DISTRICT_INFO, lookupBiharPincode, getDistrictEstimate };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.SblPincodeService;
  }
})(typeof window !== 'undefined' ? window : globalThis);
