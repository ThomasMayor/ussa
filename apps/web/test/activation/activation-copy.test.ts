import { describe, expect, it } from 'vitest'
import { appName } from '../../src/app-name.ts'
import { fr } from '../../src/i18n/fr.ts'

const decidedCopy = {
  'app.signature': 'Avancer, maintenant.',
  'state.notActivated.title': 'Activation requise',
  'state.notActivated.text':
    "Pour utiliser {app}, il vous faut votre lien d'activation personnel. Collez-le ci-dessous, ou scannez son code QR.",
  'state.notActivated.textNoCamera':
    "Pour utiliser {app}, il vous faut votre lien d'activation personnel. Collez-le ci-dessous.",
  'state.notActivated.refused.title': 'Activation refusée',
  'state.notActivated.refused.text':
    "Notre serveur n'accepte pas, ou plus, cette activation. Collez un autre lien, ou demandez-en un à la personne qui vous a donné accès à {app}.",
  'state.notActivated.installed':
    "Sur certains téléphones, l'app installée s'active à part, même si {app} est déjà activée dans le navigateur.",
  'activation.field.label': "Votre lien d'activation",
  'activation.field.hint': 'Collez ici le lien que vous avez reçu, en entier.',
  'activation.confirm': 'Activer',
  'activation.help.title': 'Comment copier mon lien ?',
  'activation.help.copy': 'Dans le message reçu, maintenez le doigt sur le lien, puis choisissez « Copier ».',
  'activation.help.paste': 'Revenez dans {app} et maintenez le doigt dans le champ, puis choisissez « Coller ».',
  'activation.help.confirm': 'Touchez « {action} ».',
  'activation.refusal.empty': "Le champ est vide. Collez d'abord votre lien d'activation.",
  'activation.refusal.otherSite':
    "Ce lien mène à une autre adresse. Collez votre lien d'activation, tel que vous l'avez reçu.",
  'activation.refusal.notHttps':
    "Ce lien ne commence pas par https://. Collez le lien entier, tel que vous l'avez reçu.",
  'activation.refusal.noToken':
    "Ce lien ne contient pas votre activation. Collez le lien entier, tel que vous l'avez reçu.",
  'activation.refusal.severalLinks':
    "Ce texte contient plusieurs liens. Collez un seul lien : votre lien d'activation.",
  'activation.refusal.notAToken':
    "Ce texte n'est pas un lien d'activation. Collez le lien que vous avez reçu, en entier.",
  'activation.or': 'ou',
  'activation.scan': 'Scanner le code QR',
  'activation.scan.privacy': "L'image de la caméra reste sur ce téléphone.",
  'activation.scan.notLoaded.title': 'Lecteur de code QR indisponible',
  'activation.scan.notLoaded.text':
    "Il n'a pas pu se charger. Réessayez dans un moment, ou collez votre lien dans le champ.",
  'activation.camera.denied.title': 'Caméra non autorisée',
  'activation.camera.denied.text':
    "Pour scanner, touchez de nouveau « {scan} » et acceptez la demande de votre téléphone. Si elle n'apparaît pas, autorisez la caméra pour cette app dans les réglages du navigateur ou du téléphone. Sans caméra, le champ suffit : collez-y votre lien.",
  'activation.camera.absent.title': 'Aucune caméra trouvée',
  'activation.camera.absent.text': "L'app n'a pas trouvé de caméra sur cet appareil. Collez votre lien dans le champ.",
  'activation.camera.unavailable.title': 'Caméra indisponible',
  'activation.camera.unavailable.text':
    "La caméra n'a pas pu s'ouvrir. Une autre app l'utilise peut-être. Réessayez dans un moment, ou collez votre lien dans le champ.",
  'scan.title': 'Scanner le code QR',
  'scan.opening': 'Ouverture de la caméra…',
  'scan.line': "Visez le code QR de votre lien d'activation.",
  'scan.notActivation': "Ce code QR n'est pas votre lien d'activation. La lecture continue.",
  'scan.cancel': 'Annuler',
  'settings.activation.title': 'Activation',
  'settings.activation.hint': "Pour utiliser un autre lien d'activation sur ce téléphone.",
  'settings.activation.replace': 'Remplacer mon activation',
  'replace.card.title': "L'activation actuelle reste en place",
  'replace.card.text':
    "Elle n'est remplacée que si le nouveau lien est accepté. Vos favoris, vos lieux et vos réglages ne changent pas.",
  'replace.field.label': "Votre nouveau lien d'activation",
  'replace.confirm': 'Remplacer',
  'replace.checking': "Vérification du nouveau lien… L'activation actuelle reste en place.",
  'replace.cancel': 'Annuler',
  'replace.done': 'Votre nouvelle activation est en place.',
  'replace.backToSettings': 'Retour aux paramètres',
  'replace.refusal.refused': "Ce lien n'est pas accepté.",
  'replace.refusal.unreachable': "La vérification n'a pas abouti. Réessayez dans un moment.",
  'replace.refusal.notKept': "Ce téléphone n'a pas pu garder la nouvelle activation.",
  'replace.refusal.cancelled': 'Remplacement annulé.',
  'replace.kept': '{app} garde son activation actuelle.',
  'openedLink.checking': "Vérification du lien d'activation ouvert…",
  'openedLink.refused': "Le lien ouvert n'est pas accepté.",
  'openedLink.malformed': "Le lien ouvert n'est pas un lien d'activation complet.",
  'openedLink.unchecked': "Le lien ouvert n'a pas pu être vérifié.",
  'openedLink.again': 'Rouvrez-le dans un moment.',
  'openedLink.close': 'Fermer le message',
}
const activationKeys =
  /^(activation|scan|replace|openedLink|settings\.activation|state\.notActivated)\.|^app\.signature$/

describe('the copy of the activation (docs/design/006-design-evaluation.md, then 006-design-handoff-2.md §9)', () => {
  it('is the one the owner decided, word for word', () => {
    expect(Object.fromEntries(Object.entries(fr).filter(([key]) => activationKeys.test(key)))).toEqual(decidedCopy)
  })

  it('names the app through its parameter only', () => {
    for (const [key, text] of Object.entries(decidedCopy)) {
      expect(text.split(/[\s.,]/), key).not.toContain(appName)
    }
  })
})
