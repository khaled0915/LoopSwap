const dhaka = new Intl.DateTimeFormat('en-BD', {
  timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short',
})

export const formatDhaka = (value: string) => dhaka.format(new Date(value))
export const fromDhakaInput = (value: string) => value + '+06:00'
export const toDhakaInput = (instant: number) => new Date(instant + 6 * 60 * 60_000).toISOString().slice(0,16)
