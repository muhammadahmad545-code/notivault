/** What Notivault can and cannot do, in the words used by the setup, the help page and the README. */
export const CAN = [
  'Keep the text of notifications from any app you choose, also after it is deleted, edited or swiped away.',
  'Keep voice notes, photos, videos and documents from folders you connect, such as WhatsApp’s, once the app has downloaded them.',
  'Open the app a notification came from, on the right screen when Android allows it.',
];
export const CANNOT = [
  'Bring back anything from before Notivault was set up.',
  'Show what the app left out. “Ali sent you a Snap” does not contain the Snap, so no app can save it. Such alerts are kept apart from real messages.',
  'Save the text of a message with no notification: a muted chat, or a chat that is open on your screen.',
  'Save a file that was never downloaded. In WhatsApp, turn on Media auto-download to save more.',
  'Save files that apps keep locked away. WhatsApp keeps its files where you can allow access; many other apps do not.',
  'Save view-once photos, videos or voice notes. They are private on purpose.',
  'Always know who sent a file. Files do not carry the sender’s name, so Notivault matches by time and length and says “Probably” when it is not certain.',
];
