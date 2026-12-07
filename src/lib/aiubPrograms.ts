// Official AIUB faculties and academic programs, verified against
// https://www.aiub.edu/about/general-information (Degrees Offered at Present).
// This is the single source of truth: update program names here only.

export const faculties = [
  { key: 'FASS', name: 'Faculty of Arts and Social Sciences' },
  { key: 'FBA', name: 'Faculty of Business Administration' },
  { key: 'FE', name: 'Faculty of Engineering' },
  { key: 'FHLS', name: 'Faculty of Health and Life Sciences' },
  { key: 'FST', name: 'Faculty of Science and Technology' },
] as const

export type FacultyKey = typeof faculties[number]['key']

export type AiubProgram = {
  name: string
  short: string
  abbr: string[]
  faculty: FacultyKey
  level: 'undergraduate' | 'graduate'
}

const program = (faculty: FacultyKey, level: AiubProgram['level'], name: string, short: string, ...abbr: string[]): AiubProgram =>
  ({ name, short, abbr, faculty, level })

export const aiubPrograms: AiubProgram[] = [
  // Faculty of Arts and Social Sciences
  program('FASS','undergraduate','BSS in Journalism and Mass Communication','Journalism (BSS)','BSS','JMC','Journalism'),
  program('FASS','undergraduate','BA in English','English (BA)','BA','English'),
  program('FASS','undergraduate','Bachelor of Laws','Law (LL.B)','LL.B','LLB','Law'),
  program('FASS','undergraduate','BSS in Economics','Economics (BSS)','BSS','Economics','ECO'),
  program('FASS','graduate','Masters in Development Studies','MDS','MDS'),
  program('FASS','graduate','Master of Laws','LL.M','LL.M','LLM'),
  program('FASS','graduate','Master of Arts in English','English (MA)','MA','MA English'),
  // Faculty of Business Administration
  program('FBA','undergraduate','Bachelor of Business Administration','BBA','BBA'),
  program('FBA','graduate','Master of Business Administration','MBA','MBA'),
  program('FBA','graduate','Executive Master of Business Administration','EMBA','EMBA'),
  // Faculty of Engineering
  program('FE','undergraduate','BSc in Mechanical Engineering','Mechanical','ME','Mechanical'),
  program('FE','undergraduate','BSc in Electrical and Electronic Engineering','EEE','EEE'),
  program('FE','undergraduate','BSc in Computer Engineering','CoE','CoE'),
  program('FE','undergraduate','BSc in Industrial and Production Engineering','IPE','IPE'),
  program('FE','undergraduate','Bachelor of Architecture','BArch','BArch','Architecture'),
  program('FE','graduate','Masters in Electrical and Electronic Engineering','MEEE','MEEE'),
  program('FE','graduate','Master of Engineering in Telecommunications','MTEL','MTEL'),
  // Faculty of Health and Life Sciences
  program('FHLS','undergraduate','BSc in Biochemistry and Molecular Biology','Biochemistry','BMB','Biochemistry'),
  program('FHLS','undergraduate','BSc in Microbiology','Microbiology','Microbiology'),
  program('FHLS','undergraduate','Bachelor of Pharmacy','Pharmacy','B.Pharm','Pharmacy'),
  program('FHLS','graduate','Masters in Public Health','MPH','MPH'),
  // Faculty of Science and Technology
  program('FST','undergraduate','BSc in Computer Science and Engineering','CSE','CSE'),
  program('FST','undergraduate','BSc in Computer Network and Cyber Security','CNCS','CNCS','Cyber Security'),
  program('FST','undergraduate','BSc in Data Science','Data Science','DS','Data Science'),
  program('FST','graduate','Master of Science in Computer Science','MSCS','MSCS','MSc CS'),
]

export const facultyName = (key: FacultyKey) => faculties.find(faculty => faculty.key === key)!.name

// Compact student-facing label for cards, falling back to the stored text for legacy values.
export function programLabel(stored: string): string {
  return findProgram(stored)?.short ?? stored
}

export function findProgram(name: string): AiubProgram | undefined {
  const needle = name.trim().toLowerCase()
  return aiubPrograms.find(entry => entry.name.toLowerCase() === needle)
}

export function searchPrograms(query: string): AiubProgram[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return aiubPrograms
  return aiubPrograms.filter(entry =>
    entry.name.toLowerCase().includes(needle) ||
    facultyName(entry.faculty).toLowerCase().includes(needle) ||
    entry.short.toLowerCase().includes(needle) ||
    entry.abbr.some(token => {
      const lowered = token.toLowerCase()
      return lowered === needle || (needle.length >= 2 && lowered.startsWith(needle))
    }))
}
