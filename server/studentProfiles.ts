import type { PoolClient } from 'pg'
import { facultyName, findProgram } from '../src/lib/aiubPrograms.js'
import { emptyProfileDetails, type ProfileDetails } from '../src/lib/profileDetails.js'
import type { Profile } from '../src/lib/skillExchange.js'
import { ApiError, object, text } from '../src/lib/requestInput.js'
import { aiubName, canonicalUniversity } from '../src/lib/universities.js'
import type { Workspace } from './exchangeAccess.js'

export async function readProfileDetails(db: PoolClient, workspace: Workspace, userId: string): Promise<ProfileDetails> {
  const { rows } = await db.query<{ details: ProfileDetails }>(
    'select details from loopswap.student_profile_details where workspace_id=$1 and user_id=$2',[workspace,userId])
  return { ...emptyProfileDetails, ...rows[0]?.details }
}

// University and program are the student's own statement. AIUB programs come from the official list,
// which also gives the faculty; every other university has free text and no faculty.
function academicIdentity(input: Record<string,unknown>, existing: ProfileDetails) {
  const program = text(input.program,'a department or program',96,0)
  const listed = program ? findProgram(program) : undefined
  // App versions from before this field send no university, so keep what is already saved.
  let university = input.university === undefined ? listed ? aiubName : existing.university
    : canonicalUniversity(text(input.university,'a university',100,0))
  if (!university && listed) university = aiubName
  if (!university && program) throw new ApiError(400,'Enter your university.')
  if (university === aiubName && program && !listed) throw new ApiError(400,'Choose your AIUB academic program from the list.')
  return { university, program, faculty: university === aiubName && listed ? facultyName(listed.faculty) : '' }
}

export async function updateProfile(db: PoolClient, actor: Profile & { workspace: Workspace }, body: Record<string,unknown>) {
  const name = text(body.name,'a display name',40,2)
  if (actor.workspace === 'showcase' && name !== actor.name) throw new ApiError(400,'Showcase persona names are fixed.')
  const input = object(body.details)
  function list(field: string, maxLength: number, uppercase = false) {
    const values = input[field]
    if (!Array.isArray(values) || values.length > 12) throw new ApiError(400,'Enter up to 12 items for each profile list.')
    return [...new Set(values.map(value => {
      const item = text(value,'a profile entry',maxLength)
      return uppercase ? item.toUpperCase() : item
    }))]
  }
  const { meetingPreference } = input
  if (meetingPreference !== 'either' && meetingPreference !== 'online' && meetingPreference !== 'campus') {
    throw new ApiError(400,'Choose a meeting preference.')
  }
  // Batch and the free-text department are retired from the UI. Legacy values already stored
  // in a student's details are carried forward untouched rather than deleted.
  const existing = await readProfileDetails(db,actor.workspace,actor.id)
  const details: ProfileDetails = {
    studentId: text(input.studentId,'a student ID',32,0),
    department: text(input.department,'a department',64,0) || existing.department,
    ...(existing.batch ? { batch: existing.batch } : {}),
    ...academicIdentity(input,existing),
    availability: text(input.availability,'your availability',120,0),
    teachSkills: list('teachSkills',48), learnSkills: list('learnSkills',48),
    courses: list('courses',24,true), helpTopics: list('helpTopics',48), meetingPreference,
    showOnLeaderboard: input.showOnLeaderboard !== false,
  }
  await db.query('update loopswap.profiles set display_name=$3 where workspace_id=$1 and user_id=$2',
    [actor.workspace,actor.id,name])
  await db.query(`insert into loopswap.student_profile_details(workspace_id,user_id,details) values ($1,$2,$3)
    on conflict(workspace_id,user_id) do update set details=excluded.details`,[actor.workspace,actor.id,details])
}
