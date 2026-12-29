/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "Focus": "Focus",
    "Write": "Écrire",
    "New mail": "Nouveau mail",
    "To": "À",
    "Subject": "Objet",
    "Message": "Message",
    "Cancel": "Annuler",
    "Write the address it goes to.": "Indiquez à quelle adresse il part.",
    "Write a message first.": "Écrivez d'abord un message.",
    "Mail sent": "Mail envoyé",
    "Your mail was not sent: {why}": "Votre mail n'a pas été envoyé : {why}",
    "Undo": "Annuler",
    "More": "Plus",
    "Copy a link": "Copier un lien",
    "Signal": "Signal",
    "Noise": "Bruit",
    "Reminders": "Rappels",
    "Done": "Terminé",
    "Reminder": "Rappel",
    "Nothing waits on you": "Rien ne vous attend",
    "Important mail, mail from your CRM contacts and reminders come due show here.": "Les mails importants, ceux de vos contacts du CRM et les rappels arrivés à échéance s'affichent ici.",
    "The mail people write you shows here.": "Les mails que l'on vous écrit s'affichent ici.",
    "No noise": "Aucun bruit",
    "Promotions, newsletters and robots' mail go here.": "Les promotions, les newsletters et les mails des robots vont ici.",
    "No reminder waiting": "Aucun rappel en attente",
    "Press Remind in a thread: it leaves your views and comes back when you said.": "Appuyez sur Rappel dans une conversation : elle quitte vos vues et revient au moment choisi.",
    "Nothing done yet": "Rien de terminé pour l'instant",
    "Press Done in a thread, or E on its line.": "Appuyez sur Terminé dans une conversation, ou sur E sur sa ligne.",
    "Reminder set for {when}": "Rappel prévu {when}",
    "Back in the views": "De retour dans les vues",
    "Remind me": "Me le rappeler",
    "Done (E)": "Terminé (E)",
    "Remind me (H)": "Me le rappeler (H)",
    "Previous (K)": "Précédente (K)",
    "Next (J)": "Suivante (J)",
    "Draft reply": "Rédiger la réponse",
    "Link copied: paste it in a ticket, a comment or a chat": "Lien copié : collez-le dans un ticket, un commentaire ou une discussion",
    "Later today": "Plus tard aujourd'hui",
    "Tomorrow morning": "Demain matin",
    "Next week": "La semaine prochaine",
    "Or when": "Ou quand",
    "Set": "Valider",
    "Drafting a reply...": "Rédaction de la réponse...",
    "No reply drafted: {why}": "Aucune réponse rédigée : {why}",
    "Today": "Aujourd'hui",
    "Try again": "Réessayer",
    "Clear the search": "Effacer la recherche",
    "Read now": "Lire maintenant",
    "Send": "Envoyer",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "Won": "Gagné",
    "Something went wrong.": "Une erreur s'est produite.",
    "Unknown sender": "Expéditeur inconnu",
    "(no subject)": "(sans objet)",
    "Could not open Gmail: {why}": "Impossible d'ouvrir Gmail : {why}",
    "Your reply was not sent: {why}": "Votre réponse n'a pas été envoyée : {why}",
    "Company": "Entreprise",
    "Stage": "Étape",
    "Last reply": "Dernière réponse",
    "Could not open the CRM: {why}": "Impossible d'ouvrir le CRM : {why}",
    "Could not file it in the CRM: {why}": "Impossible de le classer dans le CRM : {why}",
    "Inbox": "Boîte de réception",
    "Back to the list": "Retour à la liste",
    "1 file: open it in Gmail": "1 fichier : ouvrez-le dans Gmail",
    "{count} files: open it in Gmail": "{count} fichiers : ouvrez-les dans Gmail",
    "Open in Gmail": "Ouvrir dans Gmail",
    "Convert to": "Convertir en",
    "From {name}": "De {name}",
    "Reply": "Répondre",
    "Your mail could not load": "Vos mails n'ont pas pu se charger",
    "Important": "Important",
    "In short": "En bref",
    "Search mail": "Rechercher des mails",
    "Sender": "Expéditeur",
    "Reading your mail": "Lecture de vos mails",
    "Read your mail now": "Lire vos mails maintenant",
    "No date": "Sans date",
    "Yesterday": "Hier",
    "Earlier this week": "Plus tôt cette semaine",
    "Earlier this month": "Plus tôt ce mois-ci",
    "No mail matches “{search}”": "Aucun mail ne correspond à « {search} »",
    "You are all caught up.": "Vous êtes à jour.",
    "Read your mail here": "Lisez vos mails ici",
    "Your last mail shows on one line each, beside what the CRM knows of its sender.":
      "Vos derniers mails s'affichent sur une ligne chacun, à côté de ce que le CRM sait de leur expéditeur.",
    "No mail at the last read": "Aucun mail à la dernière lecture",
    "New mail shows here by itself. Which mail is read is in this app's Settings, in its menu.":
      "Les nouveaux mails s'affichent ici tout seuls. Les mails à lire se règlent dans les Paramètres de cette application, dans son menu.",
    "Title": "Fonction",
    "File again in the CRM": "Classer à nouveau dans le CRM",
    "File in the CRM": "Classer dans le CRM",
    "Filed on this contact {when}": "Classé sur ce contact : {when}",
    "Open in the CRM": "Ouvrir dans le CRM",
    "Other mail from them": "Ses autres mails",
    "Not in the CRM.": "Pas dans le CRM.",
    "Added to {name}'s notes in the CRM": "Ajouté aux notes de {name} dans le CRM",
    "Reply to {name}": "Répondre à {name}",
    "It goes from your mail account when you press Send.":
      "Elle part de votre compte mail quand vous appuyez sur Envoyer.",
    "It goes from {account} when you press Send.":
      "Elle part de {account} quand vous appuyez sur Envoyer.",
    "It shows once a read brings it in.": "Elle s'affiche dès qu'une lecture la ramène.",
    "This thread has no message to reply to yet. Read your mail again first.":
      "Cette conversation n'a pas encore de message auquel répondre. Relisez d'abord vos mails.",
    "A mail to {people} waits for your Send.": "Un mail pour {people} attend votre envoi.",
    "An agent wrote this answer. It waits for your Send.": "Un agent a écrit cette réponse. Elle attend votre envoi.",
    "An agent wrote this mail. It waits for your Send.": "Un agent a écrit ce mail. Il attend votre envoi.",
    "Change it": "Corriger",
    "Close": "Fermer",
    "Connect it": "Connecter",
    "Copies": "Copies",
    "Discard": "Supprimer",
    "Draft": "Brouillon",
    "From": "De",
    "It did not: send again": "Il n'est pas parti : renvoyer",
    "It left": "Il est parti",
    "It waits for your Send": "Il attend votre envoi",
    "Last read {when}: newer mail is not here yet.": "Dernière lecture : {when}. Les mails plus récents ne sont pas encore ici.",
    "Look": "Regarder",
    "Mark as seen": "Marquer comme vu",
    "May have left": "Peut-être parti",
    "More lines follow": "D'autres lignes suivent",
    "No mail account is connected any more.": "Plus aucun compte mail n'est connecté.",
    "{name} wrote meanwhile. Your words still answer the mail before.": "{name} a écrit entre-temps. Vos mots répondent toujours au mail d’avant.",
    "You wrote in this thread meanwhile. Your words still answer the mail before.": "Vous avez écrit dans ce fil entre-temps. Vos mots répondent toujours au mail d’avant.",
    "Answer the new mail": "Répondre au nouveau mail",
    "Nobody reads {address}. Write to a person instead.": "Personne ne lit {address}. Écrivez plutôt à une personne.",
    "Not sent": "Non envoyé",
    "Not sent to {people}": "Non envoyé à {people}",
    "Only the first words are known here.": "Seuls les premiers mots sont connus ici.",
    "Open the mail": "Ouvrir le mail",
    "Open the sent mail": "Ouvrir les mails envoyés",
    "Open this app's menu, then Settings": "Ouvrez le menu de cette application, puis Paramètres",
    "Read at {time}": "Lu à {time}",
    "Read older mail": "Lire les mails plus anciens",
    "Reading older mail": "Lecture des mails plus anciens",
    "Reading the whole mail": "Lecture du mail entier",
    "Reading your mail: {done} of {total}": "Lecture de vos mails : {done} sur {total}",
    "Reading your mail: {done} so far": "Lecture de vos mails : {done} pour l'instant",
    "Reply to all ({count})": "Répondre à tous ({count})",
    "Send again": "Renvoyer",
    "Sending to {people}": "Envoi à {people}",
    "Sent {when} to {people}": "Envoyé {when} à {people}",
    "Sent {when} to {people}, from {account}": "Envoyé {when} à {people}, depuis {account}",
    "Show the mail": "Afficher le mail",
    "Show the mails quoted below": "Afficher les mails cités dessous",
    "Sign in again": "Se reconnecter",
    "Pick your mail account in this app's settings: it is read here a minute later.": "Choisissez votre compte de messagerie dans les paramètres de cette application : vos mails sont lus ici une minute plus tard.",
    "That did not work: {why}": "Cela n'a pas fonctionné : {why}",
    "That was not kept: {why}": "Cela n'a pas été gardé : {why}",
    "The list could not be brought up to date: {why}": "La liste n'a pas pu être mise à jour : {why}",
    "The mail here goes back to {day}.": "Les mails ici remontent au {day}.",
    "The rest comes tomorrow, the newest first: a page costs one AI call, and 20 a day is the most.": "La suite arrive demain, les plus récents d'abord : une page coûte un appel à l'IA, 20 par jour au plus.",
    "The whole mail could not be read: {why}": "Le mail entier n'a pas pu être lu : {why}",
    "This mail could not load": "Ce mail n'a pas pu se charger",
    "This mail has no words.": "Ce mail n'a pas de texte.",
    "This mail is not here yet": "Ce mail n'est pas encore ici",
    "This may have left. Look in your sent mail before you send it again.": "Ce mail est peut-être parti. Regardez dans vos mails envoyés avant de le renvoyer.",
    "This waits for your Send.": "Ce mail attend votre envoi.",
    "This mail is leaving now.": "Ce mail est en train de partir.",
    "This mail has left already.": "Ce mail est déjà parti.",
    "To {people}": "À {people}",
    "To {people} and {count} more": "À {people} et {count} de plus",
    "you": "vous",
    "Who gets it": "Qui le reçoit",
    "Your mail could not be read: {why}": "Vos mails n'ont pas pu être lus : {why}",
    "Your mail is not connected yet": "Votre messagerie n'est pas encore connectée",
    "Your mail service answers too slowly.": "Votre messagerie répond trop lentement.",
    "Your mail service": "Votre messagerie",
    "Your mail service gave no more of it.": "Votre messagerie n'en a pas donné plus.",
    "Your mail to {people} may have left.": "Votre mail à {people} est peut-être parti.",
    "Your mail to {people} was not sent.": "Votre mail à {people} n'a pas été envoyé.",
    "Your reply to {name} is drafted": "Votre réponse à {name} est rédigée",
    "{account} needs a new sign in before it can send.": "{account} doit être reconnecté avant de pouvoir envoyer.",
    "{account} needs a new sign in.": "{account} doit être reconnecté.",
    "{account} needs a new sign in. Its mail stops at {when}.": "{account} doit être reconnecté. Derniers mails lus : {when}.",
    "{address} is not an address.": "{address} n'est pas une adresse.",
    "{done} mails read.": "{done} mails lus.",
    "{done} of {total} mails read.": "{done} mails lus sur {total}.",
  };

  var SAID = {
    // Why an account cannot be used, as the board says it.
    "This app uses no {name} account yet. Pick one in the app's settings.":
      "Cette application n'utilise pas encore de compte {name}. Choisissez-en un dans les paramètres de l'application.",
    "{name} is not connected yet. Sign in from Settings, Connections.":
      "{name} n'est pas encore connecté. Connectez-vous depuis Paramètres, Connexions.",
    "The connection to {name} has expired. Sign in again from Settings, Connections.":
      "La connexion à {name} a expiré. Reconnectez-vous depuis Paramètres, Connexions.",
    "Signing in to {name} is not set up any more. Set it up again in the app's settings, then sign in.":
      "La connexion à {name} n'est plus configurée. Configurez-la à nouveau dans les paramètres de l'application, puis connectez-vous.",
    "Signing in to {name} is not set up any more. Set it up again in Settings, Apps, then sign in.":
      "La connexion à {name} n'est plus configurée. Configurez-la à nouveau dans Paramètres, Applications, puis connectez-vous.",
    "This {name} account is not connected here. Connect it in the app's settings.":
      "Ce compte {name} n'est pas connecté ici. Connectez-le dans les paramètres de l'application.",
    "{account} is not connected here. Connect it in the app's settings.":
      "{account} n'est pas connecté ici. Connectez-le dans les paramètres de l'application.",
    "This {name} account has not allowed what this app needs. Allow it in Settings, Connections.":
      "Ce compte {name} n'a pas autorisé ce dont l'application a besoin. Autorisez-le dans Paramètres, Connexions.",
    "{account} has not allowed what this app needs. Allow it in Settings, Connections.":
      "{account} n'a pas autorisé ce dont l'application a besoin. Autorisez-le dans Paramètres, Connexions.",
    "Google asks you to sign in again.": "Google vous demande de vous reconnecter.",
    "{account} needs a new sign in: {why}": "{account} doit être reconnecté : {why}",
    "This thread is not here yet.": "Cette conversation n'est pas encore ici.",
    "It did not leave this page.": "Il n'a pas quitté cette page.",
    "The model answered no reply.": "Le modèle n'a donné aucune réponse.",
    "{name} is not connected any more. Connect it again in Settings.":
      "{name} n'est plus connecté. Reconnectez-le dans les Paramètres.",
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "Won": "Gagné",
  };

  var french = typeof rev0 !== "undefined" && rev0.lang === "fr";

  function known(book, key) { return Object.prototype.hasOwnProperty.call(book, key); }

  function fill(text, vars) {
    return text.replace(/\{(\w+)\}/g, function (hole, key) {
      return vars && vars[key] != null ? String(vars[key]) : hole;
    });
  }

  function T(text, vars) { return fill(french && known(FR, text) ? FR[text] : text, vars); }

  // "There is no room {id}." as a pattern that reads the id back out of the sentence.
  function read(pattern, text) {
    var keys = [];
    var source = pattern.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, function (hole, key) {
      keys.push(key);
      return "([\\s\\S]+?)";
    });
    var found = keys.length && text.match(new RegExp("^" + source + "$"));
    if (!found) return null;
    var vars = {};
    keys.forEach(function (key, i) { vars[key] = said(found[i + 1]); });
    return vars;
  }

  /** A text the app did not write itself: a job's answer, the board's refusal. */
  function said(text) {
    if (!french) return text;
    if (known(SAID, text)) return SAID[text];
    if (known(FR, text)) return FR[text];
    for (var pattern in SAID) {
      var vars = read(pattern, text);
      if (vars) return fill(SAID[pattern], vars);
    }
    return text;
  }

  T.fill = fill;
  T.said = said;
  T.lang = french ? "fr" : "en";
  T.locale = french ? "fr" : undefined; // undefined: the browser's own way to write dates

  // The words index.html holds, before the app draws any of yours.
  function page(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var text = node.data.trim().replace(/\s+/g, " ");
      if (known(FR, text)) node.data = node.data.replace(/\S[\s\S]*\S|\S/, function () { return FR[text]; });
    }
    root.querySelectorAll("[placeholder], [aria-label], [title]").forEach(function (el) {
      ["placeholder", "aria-label", "title"].forEach(function (name) {
        var value = el.getAttribute(name);
        if (value && known(FR, value)) el.setAttribute(name, FR[value]);
      });
    });
  }
  if (french) page(document.documentElement);

  return T;
})();
