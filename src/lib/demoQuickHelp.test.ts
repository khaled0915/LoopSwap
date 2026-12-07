import { expect, it } from 'vitest'
import { changeDemoQuickHelp, readDemoQuickHelp, seedQuickHelp, type DemoPersona } from './demoQuickHelp'
import type { QuickHelpCommand } from './quickHelpContract'

it('shares a guest handoff only after acceptance and keeps old chats with their participants', () => {
  const now = Date.parse('2026-12-06T12:00:00Z')
  let state = seedQuickHelp(now)
  const helpRequestId = state.requests[0].id
  const read = (actor: DemoPersona) => readDemoQuickHelp(state,actor,now).requests[0]
  function act(actor: DemoPersona, command: QuickHelpCommand) {
    state = changeDemoQuickHelp(state,actor,command,now)
  }

  expect(read('Khaled').recommendations.map(helper => helper.name)).toEqual(['Rafi','Nusrat'])
  act('Rafi',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })
  const first = { helpRequestId,claimId:read('Rafi').claim!.id }
  expect(read('Rafi').description).toBeNull()
  expect(() => act('Nusrat',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })).toThrow()
  act('Khaled',{ type:'acceptClaim',...first })
  act('Rafi',{ type:'sendMessage',...first,text:'Chat from the first session' })
  expect(() => act('Khaled',{ type:'relayHelp',...first,note:'Non-helper handoff' })).toThrow()
  expect(() => act('Rafi',{ type:'relayHelp',...first,note:'   ' })).toThrow()
  act('Rafi',{ type:'relayHelp',...first,note:'Check the event listener on the new button.' })
  expect(read('Rafi').canClaim).toBe(false)
  expect(read('Rafi').pastSessions[0].session.messages[0].text).toBe('Chat from the first session')

  act('Nusrat',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })
  const second = { helpRequestId,claimId:read('Nusrat').claim!.id }
  expect(read('Nusrat').handoffNote).toBeNull()
  act('Khaled',{ type:'acceptClaim',...second })
  expect(read('Nusrat').handoffNote).toBe('Check the event listener on the new button.')
  expect(read('Nusrat').session?.messages).toEqual([])
  expect(read('Nusrat').pastSessions).toEqual([])
  expect(read('Tanvir')).toBeUndefined()
})
