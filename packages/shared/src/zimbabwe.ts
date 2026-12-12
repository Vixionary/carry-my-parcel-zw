import type { GeoPoint } from '@cmp/types';

export interface ZimbabweHub extends GeoPoint {
  code: string;
  name: string;
  city: string;
  province: string;
  isPilotCorridor: boolean;
  corridorOrder?: number;
}

/**
 * Major Zimbabwean cities and the A5 Pilot Corridor:
 * Harare -> Chegutu -> Kadoma -> Kwekwe -> Gweru -> Bulawayo
 */
export const ZIMBABWE_HUBS: ZimbabweHub[] = [
  {
    code: 'HRE',
    name: 'Harare CBD',
    label: 'Harare, Zimbabwe',
    city: 'Harare',
    province: 'Harare Metropolitan',
    lat: -17.8292,
    lng: 31.0522,
    isPilotCorridor: true,
    corridorOrder: 1,
  },
  {
    code: 'NRT',
    name: 'Norton',
    label: 'Norton, Mashonaland West',
    city: 'Norton',
    province: 'Mashonaland West',
    lat: -17.8833,
    lng: 30.7,
    isPilotCorridor: true,
    corridorOrder: 2,
  },
  {
    code: 'CGT',
    name: 'Chegutu',
    label: 'Chegutu, Mashonaland West',
    city: 'Chegutu',
    province: 'Mashonaland West',
    lat: -18.1302,
    lng: 30.1407,
    isPilotCorridor: true,
    corridorOrder: 3,
  },
  {
    code: 'KDM',
    name: 'Kadoma',
    label: 'Kadoma, Mashonaland West',
    city: 'Kadoma',
    province: 'Mashonaland West',
    lat: -18.3333,
    lng: 29.9153,
    isPilotCorridor: true,
    corridorOrder: 4,
  },
  {
    code: 'KKW',
    name: 'Kwekwe',
    label: 'Kwekwe, Midlands',
    city: 'Kwekwe',
    province: 'Midlands',
    lat: -18.9281,
    lng: 29.8149,
    isPilotCorridor: true,
    corridorOrder: 5,
  },
  {
    code: 'GWR',
    name: 'Gweru',
    label: 'Gweru, Midlands',
    city: 'Gweru',
    province: 'Midlands',
    lat: -19.45,
    lng: 29.8167,
    isPilotCorridor: true,
    corridorOrder: 6,
  },
  {
    code: 'BYO',
    name: 'Bulawayo CBD',
    label: 'Bulawayo, Zimbabwe',
    city: 'Bulawayo',
    province: 'Bulawayo Metropolitan',
    lat: -20.1325,
    lng: 28.6265,
    isPilotCorridor: true,
    corridorOrder: 7,
  },
  {
    code: 'MTR',
    name: 'Mutare',
    label: 'Mutare, Manicaland',
    city: 'Mutare',
    province: 'Manicaland',
    lat: -18.9707,
    lng: 32.6709,
    isPilotCorridor: false,
  },
  {
    code: 'MSV',
    name: 'Masvingo',
    label: 'Masvingo, Zimbabwe',
    city: 'Masvingo',
    province: 'Masvingo',
    lat: -20.0637,
    lng: 30.8277,
    isPilotCorridor: false,
  },
  {
    code: 'CHY',
    name: 'Chinhoyi',
    label: 'Chinhoyi, Mashonaland West',
    city: 'Chinhoyi',
    province: 'Mashonaland West',
    lat: -17.3667,
    lng: 30.2,
    isPilotCorridor: false,
  },
  {
    code: 'MRD',
    name: 'Marondera',
    label: 'Marondera, Mashonaland East',
    city: 'Marondera',
    province: 'Mashonaland East',
    lat: -18.1853,
    lng: 31.5519,
    isPilotCorridor: false,
  },
  {
    code: 'VFA',
    name: 'Victoria Falls',
    label: 'Victoria Falls, Matabeleland North',
    city: 'Victoria Falls',
    province: 'Matabeleland North',
    lat: -17.9243,
    lng: 25.8572,
    isPilotCorridor: false,
  },
  {
    code: 'BBG',
    name: 'Beitbridge',
    label: 'Beitbridge, Matabeleland South',
    city: 'Beitbridge',
    province: 'Matabeleland South',
    lat: -22.2167,
    lng: 30.0,
    isPilotCorridor: false,
  },
];

export const ZIMBABWE_PHONE_REGEX = /^\+263(71|73|77|78)\d{7}$/;

export function normalizeZimbabwePhone(raw: string): string {
  const digits = raw.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+263')) return digits;
  if (digits.startsWith('263')) return `+${digits}`;
  if (digits.startsWith('07') && digits.length === 10) return `+263${digits.slice(1)}`;
  return digits;
}

export function isValidZimbabwePhone(phone: string): boolean {
  return ZIMBABWE_PHONE_REGEX.test(normalizeZimbabwePhone(phone));
}
