import { anchorReference } from './drafts.mjs';

const providedKinds = ['independent-support','conditional','same-publisher','conflict','same-work','configuration'];
const providedTargets = [
  ['archive-001','archive-008'],
  ['archive-012','archive-011'],
  ['archive-058',null],
  ['p2-driver61-damper-increase-hold','p2-driver61-damper-soften-hold'],
  ['archive-064','archive-064'],
  ['archive-027','archive-029'],
];
const additional = [
  ['rebound-recovery','independent-support','Smith and Penske independently describe poor wheel recovery on repeated bumps. Penske adjuster details stay component-specific.',
    ['p2-slow-wheel-recovery','p2-penske-rebound-packing']],
  ['diagonal-phase','conditional','The same Hyper publisher describes opposing diagonals with different track sizes and corner phases.',
    ['archive-058','p2-hyper-large-diagonal']],
  ['x-travel','complement','Inspect the LR stroke and confirm contact before considering the additional compression described for the winged wishbone package.',
    ['archive-019','p2-x-winged-lr-compression-travel']],
  ['hyper-stop-model','exception','The winged Lightning ARS stop note and winged X4–X7 exclusion apply to different hardware. Resolve chassis before selecting either.',
    ['p2-hyper-winged-rear-bottoming-package','p2-x-winged-lr-rubber-exclusion']],
  ['harris-traction-sequence','complement','An earlier steering correction can mimic a lack of drive. Observe the entry sequence and the point where side grip or forward traction is lost.',
    ['archive-001','p2-harris-side-v-forward-bite']],
  ['scope-link-mount-versus-index','configuration','Shaw birdcage indexing changes link length rather than chassis pickup height. Preserve distinct setup variables.',
    ['p2-shaw-index-entry-exit','p2-shaw-lr-upper-direction-trade']],
  ['shaw-index-directions','conditional','Indexing directions have asymmetric effects on entry and exit. Preserve both direction and phase.',
    ['p2-shaw-index-entry-exit','p2-shaw-index-free-exit']],
  ['spring-roll-span','independent-support','Hathaway and Bolles independently describe how spring installation span changes roll support. Their examples use different suspensions.',
    ['archive-042','p2-truck-arm-spring-base']],
  ['squat-versus-transfer','conflict','Driver61 attributes steady axle load changes to less squat from rear damping. Smith distinguishes geometry and pitch travel from equilibrium transfer. Withhold the questionable inference.',
    ['p2-driver61-damper-increase-hold','p2-anti-does-not-delete-transfer']],
  ['force-construction','complement','Compare the load-path sketch and the planar jacking terms. The first article specifically references Mitchell so the link is not independent corroboration.',
    ['p2-instant-center-reference-force','p2-force-center-jacking-terms']],
  ['floor-clearance','complement','Clearance sweep and pitch sweep describe different operating variables. Both are needed for floor-load sensitivity.',
    ['p2-prototype-clearance-reversal','p2-pitch-aero-sensitivity-axle']],
  ['lower-cg-with-limits','historical-assumption','The simple transfer model supports comparing CG height. The historic absolute lower-is-better language is qualified by clearance and packaging.',
    ['p2-roll-is-not-transfer','p2-track-width-cg-clearance']],
  ['rc-rubber-versus-pressure','configuration','Nonpneumatic RC foam compound choices and pneumatic kart inflation measurements use different equipment.',
    ['p2-rc-foam-no-inflation','archive-048']],
  ['line-steering-sequence','independent-support','Road driving and dirt Modified sources both give grounds to examine steering demand before applying tuning directions. Keep each domain’s examples distinct.',
    ['p2-exit-bind-steering','archive-001']],
  ['setup-transient-spring','conditional','Ride height can restore physical clearance without removing dive. Identify travel limits before changing spring or stop behavior.',
    ['p2-ride-height-v-brake-dive','p2-progressive-stop-contact']],
];

export function prepareRelations(archive, review, prepared) {
  const all = new Map([...archive.drafts,...archive.additions,...prepared.records.map(record => record.draft)]
    .map(draft => [draft.principle_id,draft]));
  function member(id,ref) {
    const evidence = ref || all.get(id)?.evidence[0];
    if (!evidence || (id && !all.has(id))) throw new Error('Unknown relationship member '+id);
    return {...evidence,principle_id:id};
  }
  const relations = [];
  function entry(id,kind,explanation,members) {
    if (kind === 'independent-support') {
      const byEdition = new Map(archive.sources.map(source => ['pdf-'+source.sha256,source.work]));
      if (new Set(members.map(m => byEdition.get(m.edition_id))).size < 2) throw new Error('Independent relation requires distinct works');
    }
    relations.push({id,kind,explanation,state:kind === 'conflict' ? 'unresolved' : 'editorial',members});
  }
  if (review.relationships.length !== providedKinds.length) throw new Error('Unmapped relationship set');
  for (const [index,related] of review.relationships.entries()) {
    const members = related.sources.map(({work,pdf_page,locator},p) =>
      member(providedTargets[index][p],anchorReference(archive,work,pdf_page,locator)));
    entry('review-relation-'+(index+1),providedKinds[index],related.interpretation,members);
  }
  for (const [id,kind,description,ids] of additional) entry(id,kind,description,ids.map(id => member(id)));
  for (const duplicate of prepared.duplicateCorpus) {
    entry('duplicate-'+duplicate.id,'duplicate','Equivalent proposition already represented by the cited Phase 1 draft.',
      [member(duplicate.target),member(null,duplicate.ref)]);
  }
  for (const item of prepared.supplement.filter(item => ['duplicate','refinement'].includes(item.disposition))) {
    entry('overlap-'+item.id.toLowerCase(),'duplicate',item.editorial_note,
      [member(item.principle_id),member(null,{edition_id:item.edition_id,pdf_page:item.pdf_page,locator:item.locator})]);
  }
  return relations;
}
