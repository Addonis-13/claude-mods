import { expect, test } from 'claude-code/testing'
import { corriger, lire, retirerVerdict } from './register'

test('fini', () => expect(lire('blabla\n\n**✅ Terminé**')).toEqual({ kind: 'fini', detail: '' }))
test('à toi', () => expect(lire('x\n**👉 À toi :** valider la maquette')).toEqual({ kind: 'a-toi', detail: 'valider la maquette' }))
test('en cours', () => expect(lire('x\n**⏳ Pas fini :** la CI tourne').detail).toBe('la CI tourne'))
test('en cours, nouveau libellé', () => expect(lire('x\n**⏳ En cours :** la CI tourne')).toEqual({ kind: 'en-cours', detail: 'la CI tourne' }))
test('à relancer', () => {
  expect(lire('x\n**⏸️ À relancer :** finir les tests')).toEqual({ kind: 'a-relancer', detail: 'finir les tests' })
  expect(lire('x\n**⏸ A relancer** : finir')).toEqual({ kind: 'a-relancer', detail: 'finir' })
})
test('bloqué', () => expect(lire('x\n- **🚧 Bloqué :** relecture de Paul')).toEqual({ kind: 'bloque', detail: 'relecture de Paul' }))
test('corriger : à relancer devient en cours, bloqué reste', () => {
  const actif = [{ description: 'Tests', status: 'running' as const }]
  expect(corriger({ kind: 'a-relancer', detail: 'x' }, actif).kind).toBe('en-cours')
  expect(corriger({ kind: 'bloque', detail: 'x' }, actif).kind).toBe('bloque')
})
test('absent',() => expect(lire('juste du texte').kind).toBe('inconnu'))

// 1. Emoji suivi du sélecteur de variante U+FE0F.
test('sélecteur de variante U+FE0F', () => {
  expect(lire('x\n**✅️ Terminé**')).toEqual({ kind: 'fini', detail: '' })
  expect(lire('x\n**👉️ À toi :** relire')).toEqual({ kind: 'a-toi', detail: 'relire' })
  expect(lire('x\n**⏳️ Pas fini :** la CI tourne')).toEqual({ kind: 'en-cours', detail: 'la CI tourne' })
})

// 2. Ligne de verdict en liste.
test('ligne en liste', () => {
  expect(lire('x\n- **✅ Terminé**')).toEqual({ kind: 'fini', detail: '' })
  expect(lire('x\n* **👉 À toi :** valider')).toEqual({ kind: 'a-toi', detail: 'valider' })
  expect(lire('x\n+ ⏳ Pas fini : build')).toEqual({ kind: 'en-cours', detail: 'build' })
  expect(lire('x\n1. **✅ Terminé**').kind).toBe('fini')
})

// 3. Les underscores du détail restent ; seul le gras/italique autour du verdict part.
test('underscores du détail gardés', () => {
  expect(lire('x\n**⏳ Pas fini :** lancer test_e2e').detail).toBe('lancer test_e2e')
  expect(lire('x\n_⏳ Pas fini :_ lancer `test_e2e`').detail).toBe('lancer test_e2e')
  expect(lire('x\n__👉 À toi__ : lire __init__.py').detail).toBe('lire __init__.py')
  expect(lire('x\n**👉 À toi** : valider **la maquette**').detail).toBe('valider la maquette')
})

const SUBMIT = { text: 'salut', wait: false, origin: { kind: 'user' } } as const

// 4. Un échec à l'envoi ne bloque jamais le message.
test("prompt.submit passe même si l'état échoue", async ($, on) => {
  on('state.set', () => {
    throw new Error('stockage indisponible')
  })
  let recu: string | undefined
  on('prompt.submit', (_, e) => {
    recu = e.text
    return { text: e.text }
  })
  const r = await $.prompt.submit(SUBMIT as never)
  expect(recu).toBe('salut')
  expect(r).toEqual(expect.objectContaining({ text: 'salut' }))
})

function tour(answer: string) {
  return { answer, durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const
}

// 5. Aucune notification ; sans verdict, pas de bandeau.
test('sans verdict : rien affiché, jamais de notification', async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('turn.complete', () => ({ text: '' }))

  await $.turn.complete(tour('x\n**✅ Terminé**') as never)
  await $.turn.complete(tour('juste du texte') as never)
  expect(toasts).toEqual([])

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'verdict-fin', component: 'AbovePrompt', surface, props: { hasSurvey: false } } as never)
    expect(await ui.find({ type: 'Text', text: /Terminé|❔|verdict/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('avec verdict : bandeau affiché', async ($, on) => {
  on('ui.toast', () => ({ value: undefined }))
  on('turn.complete', () => ({ text: '' }))
  await $.turn.complete(tour('x\n**👉 À toi :** lancer test_e2e') as never)
  const ui = await $.ui.mount({ plugin: 'verdict-fin', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never)
  expect((await ui.find({ type: 'Text', text: /test_e2e/ }))?.text).toBe(' : lancer test_e2e')
  await ui.unmount()
})

// 6. La ligne de verdict est retirée du message affiché.
test('retirerVerdict', () => {
  expect(retirerVerdict('Réponse.\n\n**👉 À toi :** valider')).toBe('Réponse.')
  expect(retirerVerdict('Réponse.\n\n**✅ Terminé**\n')).toBe('Réponse.')
  expect(retirerVerdict('Rien ici.')).toBe('Rien ici.')
  expect(retirerVerdict('**✅ Terminé** au début\na\nb\nc')).toBe('**✅ Terminé** au début\na\nb\nc')
})

// 7. Une sous-tâche qui tourne l'emporte sur « À toi » et « Terminé ».
test('corriger : sous-agent actif', () => {
  const actif = [{ description: 'Corriger les salles vides', status: 'running' as const }]
  const fini = [{ description: 'Relire', status: 'completed' as const }]
  expect(corriger({ kind: 'a-toi', detail: 'fusionner' }, actif)).toEqual({ kind: 'en-cours', detail: '« Corriger les salles vides » tourne encore' })
  expect(corriger({ kind: 'fini', detail: '' }, actif).kind).toBe('en-cours')
  expect(corriger({ kind: 'a-toi', detail: 'fusionner' }, fini)).toEqual({ kind: 'a-toi', detail: 'fusionner' })
  expect(corriger({ kind: 'a-toi', detail: 'x' }, [...actif, { description: 'B', status: 'waiting' as const }]).detail).toBe('2 sous-tâches tournent encore')
})

test('bandeau : « À toi » devient « En cours » si un agent tourne', async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  on('agent.list', () => ({ value: [{ id: 'a1', description: 'Corriger les salles vides', type: 'general-purpose', status: 'running', kind: 'local_agent' }] }) as never)
  await $.turn.complete(tour('x\n**👉 À toi :** dire si je fusionne') as never)
  const ui = await $.ui.mount({ plugin: 'verdict-fin', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never)
  expect(await ui.find({ type: 'Text', text: /En cours/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /À toi/ })).toBeUndefined()
  await ui.unmount()
})
