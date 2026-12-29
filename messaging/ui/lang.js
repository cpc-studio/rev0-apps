/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "Your calendar": "Votre agenda",
    "Messaging": "Messagerie",
    "Search chats": "Rechercher des discussions",
    "Chats": "Discussions",
    "Conversation": "Conversation",
    "Contact, mail and calendar": "Contact, mails et agenda",
    "Something went wrong.": "Une erreur s'est produite.",
    "Unknown contact": "Contact inconnu",
    "Your chats could not load": "Vos discussions n'ont pas pu se charger",
    "Try again": "Réessayer",
    "Needs a reply": "À répondre",
    "From the CRM": "Du CRM",
    "All chats": "Discussions",
    "Groups": "Groupes",
    "Reading your chats": "Lecture de vos discussions",
    "Last read {when}. Press to read now": "Dernière lecture {when}. Appuyez pour lire maintenant",
    "Read your chats now": "Lire vos discussions maintenant",
    "WhatsApp is not connected to this app.": "WhatsApp n'est pas connecté à cette application.",
    "Connect it in Settings, and your chats are read here a few minutes later.": "Connectez-le dans les Paramètres, et vos discussions seront lues ici quelques minutes plus tard.",
    "The board says: {why}": "Le tableau indique : {why}",
    "Last read: {when}": "Dernière lecture : {when}",
    "The last read failed.": "La dernière lecture a échoué.",
    "Read now": "Lire maintenant",
    "Group chat": "Discussion de groupe",
    "No messages yet": "Pas encore de message",
    "Voice message": "Message vocal",
    "Picture": "Photo",
    "Video": "Vidéo",
    "File": "Fichier",
    "Sticker": "Autocollant",
    "Something other than text": "Autre chose que du texte",
    "Number not known": "Numéro inconnu",
    "No chat matches “{search}”": "Aucune discussion ne correspond à « {search} »",
    "Clear the search": "Effacer la recherche",
    "Nothing waits for your reply": "Rien n'attend votre réponse",
    "You are all caught up.": "Vous êtes à jour.",
    "No chat in this view": "Aucune discussion dans cette vue",
    "Read your chats here": "Lisez vos discussions ici",
    "Your WhatsApp chats show here, those waiting for your reply first.": "Vos discussions WhatsApp s'affichent ici, d'abord celles qui attendent votre réponse.",
    "Mark as replied": "Marquer comme répondu",
    "Marked as replied": "Marqué comme répondu",
    "Reply": "Répondre",
    "Convert to": "Convertir en",
    "Schedule on the calendar": "Planifier dans l'agenda",
    "Could not read your chats.": "Impossible de lire vos discussions.",
    "Call with {name}": "Appel avec {name}",
    "Turn this message into a ticket, an issue or a deal": "Faire de ce message un ticket, une issue ou une affaire",
    "The messages could not be read.": "Les messages n'ont pas pu être lus.",
    "No messages in this chat": "Aucun message dans cette discussion",
    "Not read yet": "Pas encore lue",
    "Read the messages": "Lire les messages",
    "Messages in between are missing here.": "Il manque des messages ici.",
    "Reading the messages in between": "Lecture des messages manquants",
    "Read them": "Les lire",
    "This chat is not kept here": "Cette discussion n'est pas gardée ici",
    "Send this reply to {name} on WhatsApp?": "Envoyer cette réponse à {name} sur WhatsApp ?",
    "Cancel": "Annuler",
    "Confirm": "Confirmer",
    "Back to the list": "Retour à la liste",
    "Summarize this chat": "Résumer cette discussion",
    "Pick a chat": "Choisissez une discussion",
    "Its messages show here, with a reply you send from the app.": "Ses messages s'affichent ici, avec une réponse que vous envoyez depuis l'application.",
    "Send": "Envoyer",
    "Reply to {name}": "Répondre à {name}",
    "Kept as a draft: send it from this app's menu": "Gardé en brouillon : envoyez-le depuis le menu de l'application",
    "Your reply was not sent: {why}": "Votre réponse n'a pas été envoyée : {why}",
    "Sending": "Envoi en cours",
    "Waits for your Send": "Attend votre envoi",
    "Discard": "Abandonner",
    "This may have left. Look in WhatsApp before you send it again.": "Ce message est peut-être parti. Regardez dans WhatsApp avant de le renvoyer.",
    "Not sent": "Non envoyé",
    "Maybe sent": "Peut-être envoyé",
    "Not sent: {why}": "Non envoyé : {why}",
    "Not sent: you discarded it.": "Non envoyé : vous l'avez abandonné.",
    "Send again": "Renvoyer",
    "Remove": "Retirer",
    "Message removed": "Message retiré",
    "Undo": "Annuler",
    "Open": "Ouvrir",
    "Your message to {name} was not sent": "Votre message à {name} n'a pas été envoyé",
    "Your message to {name} may have left": "Votre message à {name} est peut-être parti",
    "Chat summarized": "Discussion résumée",
    "There is nothing to summarize yet": "Il n'y a encore rien à résumer",
    "Follow up with {name}": "Relancer {name}",
    "From the WhatsApp chat with {name}:": "Depuis la discussion WhatsApp avec {name} :",
    "Title": "Titre",
    "Starts": "Début",
    "Ends": "Fin",
    "Guest email": "E-mail de l'invité",
    "Add a Google Meet link": "Ajouter un lien Google Meet",
    "Schedule": "Planifier",
    "From the WhatsApp chat with {name}": "Depuis la discussion WhatsApp avec {name}",
    "On your calendar": "Dans votre agenda",
    "The end must come after the start.": "La fin doit venir après le début.",
    "It may be in your calendar already. Look there before you press Schedule again.": "L'événement est peut-être déjà dans votre agenda. Regardez-y avant d'appuyer à nouveau sur Planifier.",
    "Your calendar has not answered yet": "Votre agenda n'a pas encore répondu",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "Won": "Gagné",
    "Not in the CRM.": "Pas dans le CRM.",
    "Add to the CRM": "Ajouter au CRM",
    "Link a contact": "Lier un contact",
    "Company": "Entreprise",
    "Email": "E-mail",
    "Last reply": "Dernière réponse",
    "File again in the CRM": "Classer à nouveau dans le CRM",
    "File in the CRM": "Classer dans le CRM",
    "Filed {when}": "Classée {when}",
    "Open in the CRM": "Ouvrir dans le CRM",
    "Link another": "Lier un autre",
    "(no subject)": "(sans objet)",
    "No mail from {address}.": "Aucun mail de {address}.",
    "Their mail": "Leurs mails",
    "Calendar": "Agenda",
    "No event with them.": "Aucun événement avec eux.",
    "Contact": "Contact",
    "Link": "Lier",
    "Linked to {name}": "Lié à {name}",
    "Added to {name}'s notes in the CRM": "Ajouté aux notes de {name} dans le CRM",
    "Could not file it in the CRM: {why}": "Impossible de le classer dans le CRM : {why}",
    "An agent is adding them to the CRM": "Un agent l'ajoute au CRM",
    "Could not open {what}: {why}": "Impossible d'ouvrir {what} : {why}",
    "the CRM": "le CRM",
    "the Inbox": "la Boîte de réception",
    "Write": "Écrire",
    "New message": "Nouveau message",
    "To": "À",
    "Message": "Message",
    "It goes on WhatsApp.": "Il part sur WhatsApp.",
    "A name or a number": "Un nom ou un numéro",
    "Pick one of your chats.": "Choisissez une de vos discussions.",
    "{n} chats have this name. Pick one by its number.": "{n} discussions portent ce nom. Choisissez la vôtre par son numéro.",
    "Write a message first.": "Écrivez d'abord un message.",
    "Your message was not sent: {why}": "Votre message n'a pas été envoyé : {why}",
    "More": "Plus",
    "Reading the messages": "Lecture des messages",
    "Summarizing the chat": "Résumé de la discussion en cours",
  };

  var SAID = {
    "{name} is not connected any more. Connect it again in Settings.":
      "{name} n'est plus connecté. Reconnectez-le dans les Paramètres.",
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
    "Not connected to WhatsApp": "WhatsApp n'est pas connecté",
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
