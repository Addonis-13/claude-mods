# claude-mods

Mods Claude Code de Sélim, en un seul marketplace.

| Mod | Ce qu'il fait | Où il vit |
|---|---|---|
| `verdict-fin` | Chaque réponse finit par « ✅ Terminé », « 👉 À toi : … », « ⏳ En cours : … » (Claude revient seul), « ⏸️ À relancer : … » (il faut lui écrire) ou « 🚧 Bloqué : … » (on attend un tiers), affiché en bandeau au-dessus de la saisie. Tant qu'un sous-agent tourne, le bandeau dit « En cours ». | `plugins/verdict-fin/` |
| `be-not-afraid` | Le thème Baroque Nocturne. | dépôt `Addonis-13/baroque-nocturne` |

## Installer (sur le portable)

```bash
claude plugin marketplace add Addonis-13/claude-mods
```

```bash
claude plugin install verdict-fin@claude-mods
```

Puis relancer Claude Code : après une réponse, le bandeau apparaît au-dessus de la saisie.
Dans l'app (session cloud), le bandeau ne s'affiche pas ; la ligne de verdict reste dans la réponse.
Une réponse sans ligne de verdict n'affiche rien (le bandeau du verdict précédent disparaît).

## Mettre à jour

```bash
claude plugin marketplace update claude-mods
```

```bash
claude plugin update verdict-fin@claude-mods
```

Puis relancer Claude Code ; `claude plugin list` doit montrer la nouvelle version.

## Versions de verdict-fin

- **0.4.0** : « Pas fini » se scinde en « ⏳ En cours » (Claude revient seul, sans qu'on lui écrive) et « ⏸️ À relancer » (rien ne tourne, il faut lui écrire) ; nouvel état « 🚧 Bloqué » quand on attend un tiers. Un récapitulatif de plusieurs fils compte les fils au lieu de répéter leurs verdicts. Les anciens « Pas fini » restent lus comme « En cours ».
- **0.3.0** : « Pas fini » tant qu'un sous-agent, un fil ou une tâche de fond tourne. La consigne l'exige, et le mod le contrôle pour les sous-agents : un « À toi » ou un « Terminé » donné pendant qu'un sous-agent travaille devient « ⏳ Pas fini : « <sous-tâche> » tourne encore ». Les commandes et CI en arrière-plan ne sont couvertes que par la consigne.
- **0.2.0** : bandeau du bas seul, ligne de verdict masquée dans le message, plus de notification.

## Tester

```bash
claude plugin test plugins/verdict-fin
```
