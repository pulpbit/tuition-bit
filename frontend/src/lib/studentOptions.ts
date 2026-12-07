export const STANDARDS = [
  'Jr. Kg',
  'Sr. Kg',
  '1st',
  '2nd',
  '3rd',
  '4th',
  '5th',
  '6th',
  '7th',
  '8th',
  '9th',
  '10th',
];

export const DEFAULT_SCHOOLS = [
  'Asadullah',
  'Al-Hidayah',
  'Al-Nadi-Ul-Falah',
  'Al-Ahsan',
  'Moonstar',
  'Dosti',
  'Knowledge Hub',
  'Mumbra Public',
  'Symbiosis',
  'Winsome Flora',
  'S.N.M.',
  'Radiant',
  'Genius',
  'Hilal Public',
  'Al-Furqan',
  'The Diamond',
  'Falcon Wings',
];

export const BOARDS = ['Maharashtra', 'CBSE', 'ICSE'];

export function schoolOptionsWithSaved(existingSchools: string[]): string[] {
  const knownSchools = new Set(DEFAULT_SCHOOLS.map((school) => school.toLocaleLowerCase()));
  const savedSchools = new Map<string, string>();

  for (const rawSchool of existingSchools) {
    const school = rawSchool.trim();
    const key = school.toLocaleLowerCase();
    if (school && !knownSchools.has(key) && !savedSchools.has(key)) {
      savedSchools.set(key, school);
    }
  }

  return [
    ...DEFAULT_SCHOOLS,
    ...[...savedSchools.values()].sort((a, b) => a.localeCompare(b)),
  ];
}
