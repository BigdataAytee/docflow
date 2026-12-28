/**
 * Turning a phone number as people write it into the one WhatsApp takes.
 *
 * "0803 555 0142" is how a Nigerian number is written and dialled at home,
 * and `wa.me/08035550142` is nobody. The leading zero gives way to the
 * country's code. ITU E.164 country codes; `length` is the national number's,
 * for countries that write no zero in front. A country not listed is left as
 * it was typed.
 */

const WITH_ZERO: Readonly<Record<string, string>> = {
  NG: '234', GH: '233', KE: '254', ZA: '27', UG: '256', TZ: '255', RW: '250', ZM: '260', ZW: '263',
  ET: '251', EG: '20', MA: '212', DZ: '213', LY: '218', SD: '249', SS: '211', CD: '243', MW: '265',
  NA: '264', SL: '232', LR: '231', MG: '261', GB: '44', IE: '353', FR: '33', DE: '49', NL: '31',
  BE: '32', CH: '41', AT: '43', SE: '46', FI: '358', TR: '90', UA: '380', IN: '91', PK: '92',
  BD: '880', LK: '94', NP: '977', AE: '971', SA: '966', JO: '962', LB: '961', IQ: '964', IL: '972',
  AU: '61', NZ: '64', JP: '81', KR: '82', CN: '86', TW: '886', TH: '66', VN: '84', MY: '60',
  ID: '62', PH: '63', BR: '55',
}

const WITHOUT_ZERO: Readonly<Record<string, readonly [code: string, length: number]>> = {
  US: ['1', 10], CA: ['1', 10], JM: ['1', 10], TT: ['1', 10], MX: ['52', 10], ES: ['34', 9],
  PT: ['351', 9], PL: ['48', 9], DK: ['45', 8], NO: ['47', 8], GR: ['30', 10], SG: ['65', 8],
  HK: ['852', 8], CI: ['225', 10], SN: ['221', 9], CM: ['237', 9], BJ: ['229', 10], TG: ['228', 8],
  BF: ['226', 8], ML: ['223', 8], NE: ['227', 8], GN: ['224', 9], GA: ['241', 8], CO: ['57', 10],
  PE: ['51', 9], CL: ['56', 9], QA: ['974', 8], KW: ['965', 8], BH: ['973', 8], OM: ['968', 8],
  TN: ['216', 8], AO: ['244', 9], MZ: ['258', 9], BW: ['267', 8], GM: ['220', 7],
}

/** Somebody with two numbers is called, and written to, on the first. */
export const firstNumber = (phone: string | undefined): string => (phone ?? '').split(/[,;/]/)[0]?.trim() ?? ''

/** Digits only, country code first. Empty when there is no number at all. */
export function internationalDigits(phone: string | undefined, region: string): string {
  const written = firstNumber(phone)
  const digits = written.replace(/\D/g, '')
  if (digits === '' || written.startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)

  const plain = WITHOUT_ZERO[region.toUpperCase()]
  if (plain !== undefined) return digits.length === plain[1] ? plain[0] + digits : digits

  const code = WITH_ZERO[region.toUpperCase()]
  return code !== undefined && digits.startsWith('0') ? code + digits.slice(1) : digits
}
