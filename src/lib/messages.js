import { formatDay, formatTime, timeZone } from './format';

export const TEMPLATES = {
  invite: 'Interview invite',
  reminder: 'Interview reminder',
  followUp: 'Still reviewing',
  rejection: 'Not moving forward',
};

/** Plain-text drafts. Nothing is sent or changed until the admin does it in their own email app. */
export function draftMessage(template, { name, jobTitle, companyName, inviteUrl, slot }) {
  const first = name.split(' ')[0];
  const sign = `\n\nBest,\n${companyName} hiring team`;
  const drafts = {
    invite: [
      `Interview for ${jobTitle} at ${companyName}`,
      `Hi ${first},\n\nThanks for applying for ${jobTitle}. We liked your application and would like to talk.\n\nPick a time that suits you here:\n${inviteUrl ?? ''}\n\nThe link is private to you and works for 14 days. You can use it to change or cancel your time too.`,
    ],
    reminder: [
      `Your ${jobTitle} interview`,
      slot && `Hi ${first},\n\nA reminder about your ${jobTitle} interview:\n\n${formatDay(slot.startsAt)}, ${formatTime(slot.startsAt)} (${timeZone} time)\nWith ${slot.interviewer}\n${slot.meetingUrl}\n\nIf the time no longer works, use your booking link to pick another one.`,
    ],
    followUp: [
      `Your ${jobTitle} application`,
      `Hi ${first},\n\nA quick update: we are still reviewing applications for ${jobTitle}, and yours is one of them. We will write again as soon as we have a decision.\n\nThank you for your patience.`,
    ],
    rejection: [
      `Your ${jobTitle} application`,
      `Hi ${first},\n\nThank you for applying for ${jobTitle} and for the time you put into it. We have decided not to move forward with your application this time.\n\nYou are welcome to apply for other roles with us. We wish you the best with your search.`,
    ],
  };
  const [subject, body] = drafts[template];
  return { subject, body: body + sign };
}

export const mailto = (to, { subject, body }) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
