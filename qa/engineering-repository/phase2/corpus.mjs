import { cleanText } from '../intake.mjs';
import { detectors } from '../topics.mjs';

const additionalPatterns = [
  ['instant-center',/\binstant(?:aneous)? cent(?:er|re)s?\b/i],
  ['axle-location',/\b(?:axle location|bearing carrier|brake floater|shackle|birdcage)\b/i],
  ['shaft-speed',/\bshaft (?:speed|velocit(?:y|ies))\b/i],
  ['droop',/\b(?:droop|extension travel|rebound travel)\b/i],
  ['ackermann',/\backermann\b/i],
  ['tire-construction',/\b(?:sidewall|tire construction|tyre construction|carcass|radial ply)\b/i],
  ['tire-compound',/\b(?:compound|durometer|heat cycles?)\b/i],
  ['track-evolution',/\b(?:rain line|streaky|cushion|rubbered|grip changes|wet line)\b/i],
  ['gearing',/\b(?:gear ratio|final drive|rolling radius|wheel rpm)\b/i],
  ['traction',/\b(?:traction|wheelspin|wheel spin|drive off)\b/i],
  ['center-of-gravity',/\b(?:cent(?:er|re) of gravity|c\.\s*g\.)/i],
  ['bump-stop',/\b(?:bump stops?|bump rubbers?|packers?)\b/i],
  ['brake-release',/\b(?:brake release|trail[- ]braking|brake pressure)\b/i],
  ['track-width',/\b(?:track width|tread width|wheel track)\b/i],
];
const signals = [
  ['conditional',/\b(?:if|unless|except|only when|depending|otherwise|when combined)\b/i],
  ['direction',/\b(?:increas\w*|decreas\w*|rais\w*|lower\w*|stiffen\w*|soften\w*|reduc\w*)\b/i],
  ['mechanism',/\b(?:because|due to|causes?|results? in|therefore|contribut\w*)\b/i],
  ['measurement',/\b(?:measure\w*|compar\w*|trace|verify|gauges?|record\w*)\b/i],
  ['formula',/\b(?:equation|formula|proportional|divid\w*|ratio|coefficient)\b|=/i],
];
const heldWorks = new Set(['B1-01','B1-16','B1-18','B2-32']);

// Offsets use JavaScript string indices on the same normalized page body saved by Phase 1.
// No excerpts leave the private store and these leads never become engineering claims automatically.
export function scanCorpus(archive) {
  const pages = [], leads = [];
  const topicPatterns = [...detectors,...additionalPatterns];
  for (const [work,source] of archive.current) {
    const edition_id = 'pdf-' + source.sha256;
    for (let pdf_page = 1; pdf_page <= source.pages; pdf_page++) {
      const body = cleanText(archive.indexed.get(work)?.get(pdf_page)?.body);
      const topics = new Set();
      const pageLeads = [];
      if (body && !heldWorks.has(work)) {
        // Split at sentence/list markers and keep every qualifying span. OCR or table
        // fragments without a detectable topic remain visible as no-rule-hit pages.
        for (const match of body.matchAll(/[^.!?•]+(?:[.!?](?!\s+\p{Lu})[^.!?•]*)*/gu)) {
          const phrase = match[0].trim();
          if (phrase.length < 24) continue;
          const hits = [...new Set(topicPatterns.filter(([,pattern]) => pattern.test(phrase)).map(([id]) => id))];
          const cues = signals.filter(([,pattern]) => pattern.test(phrase)).map(([id]) => id);
          if (!hits.length || !cues.length) continue;
          hits.forEach(id => topics.add(id));
          pageLeads.push({edition_id,pdf_page,start_offset:match.index,end_offset:match.index+match[0].length,
            topics:hits,signals:cues});
        }
      }
      pages.push({edition_id,pdf_page,topics:[...topics],signal_count:pageLeads.length,disposition:
        !body ? 'no-text' : heldWorks.has(work) ? 'metadata-only' : pageLeads.length ? 'review-leads' : 'no-rule-hit'});
      leads.push(...pageLeads);
    }
  }
  return {pages,leads};
}
