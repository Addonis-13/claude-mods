import { atom, read, update } from 'claude-code'
import type { AgentInfo, AgentStatus, Register } from 'claude-code'

import type { Verdict } from '../types'

const dernier = atom({ plugin: 'verdict-fin', key: 'dernier' } as const, null)

const CONSIGNE = `À la toute fin de chaque réponse qui clôt ton tour (pas dans les messages intermédiaires), ajoute une dernière ligne, seule, choisie honnêtement parmi :
- \`**✅ Terminé**\` : la demande est entièrement faite (livrée, poussée, vérifiée selon ce qu'elle exigeait) et l'utilisateur n'a rien à faire.
- \`**👉 À toi :** <action précise en moins de 12 mots>\` : il reste quelque chose que seul l'utilisateur peut faire ou trancher (répondre à une question, valider une maquette, approuver, tester sur son poste…).
- \`**⏳ En cours :** <ce qui tourne, en moins de 12 mots>\` : un travail continue sans l'utilisateur et tu seras relancé tout seul à sa fin (sous-agent, fil, tâche de fond, CI surveillée).
- \`**⏸️ À relancer :** <ce qui reste, en moins de 12 mots>\` : tu n'as pas fini, mais rien ne tourne : la suite ne viendra que si l'utilisateur t'écrit (étape remise au prochain tour, limite atteinte).
- \`**🚧 Bloqué :** <par qui ou quoi, en moins de 12 mots>\` : ni toi ni l'utilisateur ne pouvez avancer, on attend un tiers ou un correctif (relecture d'un collègue, service en panne, CI cassée ailleurs).
Tant qu'un sous-agent, un fil ou une tâche de fond que tu as lancé tourne encore, c'est En cours, même si tu poses aussi une question : l'utilisateur ne doit pas croire qu'on l'attend.
Quand ta réponse récapitule plusieurs fils, le verdict les compte (« 3 fils sur 4 en cours ») au lieu de reprendre le détail de chacun.
Ne dis jamais Terminé s'il reste un commit, un push, une vérification ou une question ouverte. Cette ligne est lue par une extension qui l'affiche à l'utilisateur.`

// Entre le libellé et le détail : espaces, deux-points et gras/italique (`**👉 À toi :** x`, `**👉 À toi** : x`).
const SEP = '[\\s*_]*:?[\\s*_]*'

const MOTIFS: [Verdict['kind'], RegExp][] = [
  ['fini', /^✅\s*Termin[ée]/i],
  ['a-toi', new RegExp(`^👉\\s*[ÀA] toi${SEP}(.*)$`, 'iu')],
  // « Pas fini » : libellé des versions ≤ 0.3, encore lu dans les vieux messages.
  ['en-cours', new RegExp(`^⏳\\s*(?:En cours|Pas fini)${SEP}(.*)$`, 'iu')],
  ['a-relancer', new RegExp(`^⏸\\s*[ÀA] relancer${SEP}(.*)$`, 'iu')],
  ['bloque', new RegExp(`^🚧\\s*Bloqu[ée]${SEP}(.*)$`, 'iu')],
]

/**
 * Ramène une ligne à « emoji libellé détail » : sans sélecteur de variante
 * (U+FE0F), sans puce de liste, sans code en ligne ni gras/italique autour du
 * verdict. Les underscores à l'intérieur des mots (`test_e2e`) restent.
 */
function nettoyer(ligne: string): string {
  return ligne
    .replace(/️/g, '')
    .replace(/`/g, '')
    .trim()
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^[*_\s]+/, '')
    .replace(/[*_\s]+$/, '')
    .replace(/\*/g, '')
}

function chercher(lignes: string[]): { index: number; verdict: Verdict } | null {
  const debut = Math.max(0, lignes.length - 3)
  for (let i = lignes.length - 1; i >= debut; i--) {
    const ligne = nettoyer(lignes[i] ?? '')
    for (const [kind, motif] of MOTIFS) {
      const m = motif.exec(ligne)
      if (m) return { index: i, verdict: { kind, detail: kind === 'fini' ? '' : (m[1] ?? '').trim() } }
    }
  }
  return null
}

export function lire(answer: string): Verdict {
  return chercher(answer.trim().split('\n'))?.verdict ?? { kind: 'inconnu', detail: '' }
}

/** Le texte sans sa ligne de verdict : le bandeau du bas suffit. */
export function retirerVerdict(text: string): string {
  const lignes = text.replace(/\s+$/, '').split('\n')
  const trouve = chercher(lignes)
  if (!trouve) return text
  lignes.splice(trouve.index, 1)
  return lignes.join('\n').replace(/\s+$/, '')
}

const EN_VIE: ReadonlySet<AgentStatus> = new Set(['pending', 'running', 'waiting'])

/**
 * Filet de sécurité : tant qu'un sous-agent tourne, ni « À toi », ni « Terminé »,
 * ni « À relancer » (Claude sera relancé seul). Le verdict devient « En cours »
 * et nomme la sous-tâche ; le tour suivant, déclenché à la fin de l'agent,
 * recalcule le bandeau. « Bloqué » reste : l'agent ne lève pas l'attente d'un tiers.
 */
export function corriger(v: Verdict, agents: readonly Pick<AgentInfo, 'description' | 'status'>[]): Verdict {
  if (v.kind !== 'a-toi' && v.kind !== 'fini' && v.kind !== 'a-relancer') return v
  const actifs = agents.filter(a => EN_VIE.has(a.status))
  if (actifs.length === 0) return v
  const nom = actifs[0]?.description?.trim() || 'une sous-tâche'
  const detail = actifs.length === 1 ? `« ${nom} » tourne encore` : `${actifs.length} sous-tâches tournent encore`
  return { kind: 'en-cours', detail }
}

const LIBELLE: Record<Exclude<Verdict['kind'], 'inconnu'>, { icone: string; texte: string; couleur: string }> = {
  fini: { icone: '✅', texte: 'Terminé — rien à faire de ton côté', couleur: 'green' },
  'a-toi': { icone: '👉', texte: 'À toi', couleur: 'yellow' },
  'en-cours': { icone: '⏳', texte: 'En cours — je reviens seul', couleur: 'cyan' },
  'a-relancer': { icone: '⏸️', texte: 'À relancer — écris-moi pour la suite', couleur: 'magenta' },
  bloque: { icone: '🚧', texte: 'Bloqué', couleur: 'red' },
}

export const register: Register = on => {
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return { ...r, sections: [...r.sections, { id: 'verdict-fin:consigne', text: CONSIGNE, scope: 'session' }] }
  })

  // Efface le bandeau à l'envoi. Un échec ici ne doit jamais bloquer l'envoi :
  // l'effacement est tenté à part, et le `.catch` laisse passer le message.
  on('prompt.submit', async ($, e, next) => {
    if (!e.isMeta && !e.command) {
      try {
        await update($, dernier, () => null)
      } catch {
        // Le bandeau garde l'ancien verdict : sans gravité.
      }
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && e.reason === 'answer') {
      let agents: AgentInfo[] = []
      try {
        agents = await $.agent.list()
      } catch {
        // Liste indisponible : on garde le verdict du modèle.
      }
      const v = corriger(lire(e.answer), agents)
      // Sans verdict, pas de bandeau. Plus de notification : le bandeau suffit.
      if (v.kind === 'inconnu') {
        await update($, dernier, () => null)
      } else {
        await update($, dernier, () => v)
      }
    }
    return next(e)
  })

  // Masque la ligne de verdict dans la réponse affichée (le message stocké reste intact).
  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (e.props.isSummary) return next(e)
    const text = retirerVerdict(e.props.text)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = await read($, dernier)
    if (e.props.hasSurvey || v === null || v.kind === 'inconnu') return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const l = LIBELLE[v.kind]
    return (
      <Box>
        <Text color={l.couleur} weight="bold">
          {l.icone} {l.texte}
        </Text>
        {v.detail ? <Text> : {v.detail}</Text> : null}
      </Box>
    )
  })
}
