// RoamCut. Author: Ajay Reddy Gopu
/** The terms and privacy notice, in plain words, shown the same way in every app. */

/** Change this date whenever the words below change, and everyone is asked to agree again. */
export const termsVersion = '2026-12-28';
export type Section = { title: string; text: string };

export const terms: Section[] = [
  { title: 'Who can use RoamCut', text: 'You need to be 16 or over to have your own account. If you are under 16, a parent or guardian must link your account and choose what is on. Films written by AI are for people of 18 and over.' },
  { title: 'Films are made by computers, not people', text: 'RoamCut makes films automatically. AI chooses pictures, writes words and reads them aloud, based on what you ask for. No person at RoamCut writes, checks or approves your film. It can be wrong, out of date or unfair to someone, even when it shows a source.' },
  { title: 'You decide what to post', text: 'Watch the whole film and check its facts before you share it. Once you post it, it is your post and you are responsible for it. Say that it was made with AI wherever Instagram, YouTube, TikTok or the law asks you to.' },
  { title: 'Your photos, clips and words', text: 'They stay yours. You let us store and change them only to give you the service you asked for. Add only things you made or are allowed to use, and get permission from people who can be recognised, above all children.' },
  { title: 'Pictures and facts we find', text: 'We look for pictures that their owners let everyone use, and we give you the credits that some licences ask for. Keep those credits in your post. If an owner tells us that a picture should not be used, we may remove it.' },
  { title: 'What you must not make', text: 'Do not use RoamCut to harass or threaten anyone, to pretend to be someone else, to spread lies about real people, to show sexual content or children in an unsafe way, to break the law, or to send spam. We can remove content and close accounts that do.' },
  { title: 'Plans and payments', text: 'The price and what you get are shown before you pay. Monthly and yearly plans renew until you cancel, which you can do at any time in the app. If our service does not work as described, tell us and we will put it right or refund you. Nothing here takes away the rights that the law gives you as a customer.' },
  { title: 'When something goes wrong', text: 'We work hard to keep RoamCut running, but it depends on other services and may stop at times. We are responsible for loss that we cause and could have foreseen. We do not limit our responsibility where the law does not allow it.' },
  { title: 'Problems and complaints', text: 'If anything in a film worries you, tell the RoamCut contact support centre. Open the film and choose Report a problem, or open Inbox and choose Report a problem. A person will read it and reply in your inbox.' },
  { title: 'Changes and ending', text: 'If we change these terms in a way that matters, we ask you to agree again before you carry on. You can delete your account at any time under Me, Privacy and account. The law of England and Wales applies, and you can also use the courts where you live in the UK.' },
];

export const privacy: Section[] = [
  { title: 'Who we are', text: 'RoamCut is run by Ajay Reddy Gopu in the United Kingdom, who decides how your information is used. Contact us through Report a problem in the app.' },
  { title: 'What we collect', text: 'Your email, name and date of birth. The photos, clips, words and prompts you give us. The films made from them. Your plan and payment records, but never your card number. Messages to support, and which days you used the app.' },
  { title: 'Your location', text: 'We ask before we use it, and only when you tap something that needs it, such as finding pictures around you. We never follow you in the background. You can always type a place instead, and you can switch it off in your phone settings.' },
  { title: 'Your camera, microphone and photos', text: 'Your phone asks you first. We use the camera and microphone only while you are filming or scanning. We see only the photos and clips you choose, never the rest of your library.' },
  { title: 'Why we may use it', text: 'To give you the service you signed up for, to keep accounts safe, to keep the records that the law asks for, and, where we ask, because you said yes. You can change your mind at any time. We do not sell your information or show you adverts based on it.' },
  { title: 'Companies that help us', text: 'Google and Anthropic run the AI that reads your request and looks at the pictures in it. Google also makes the voices. Supabase and Cloudflare store accounts and files. Stripe and PayPal take payments. Expo and Resend send alerts and emails. Some of them work outside the UK, with the protections that UK law asks for.' },
  { title: 'How long we keep it', text: 'Your phone keeps only your finished films, in its RoamCut folder. Once a film is saved there, we delete it and the pictures and clips behind it from our servers, and the working copies from your phone. If it is never saved, we delete it after 7 days. We never touch your own photo library. If you lose your phone, we cannot bring your films back. Clips on the live map last 12 hours. Account details stay until you delete your account. Payment and safety records stay for as long as the law asks.' },
  { title: 'Children', text: 'Under 16s need a parent or guardian, who can see and change what is switched on. Under 18s have private profiles and cannot use AI writing or be shown brand deals.' },
  { title: 'Your rights', text: 'You can see, correct, download or delete your information under Me, Privacy and account. You can also ask us to stop using it in some way. If you are unhappy with our answer, you can complain to the Information Commissioner’s Office at ico.org.uk.' },
];

/** What people see beside every film, so that nobody mistakes it for something a person made. */
export const madeByAi = {
  title: 'Made by AI, not by a person',
  text: 'This was made automatically from what you asked for. Nobody at RoamCut wrote or checked it, and it can get things wrong. Watch it through and check the facts before you post.',
  help: 'Something not right? Tell the RoamCut contact support centre.',
};

/** Whether someone still has to agree, because they never did or the terms have changed. */
export const mustAgree = (agreed: string | null | undefined) => !agreed || agreed < termsVersion;
