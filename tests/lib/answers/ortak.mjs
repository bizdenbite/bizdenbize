// Answers of the database functions that several groups of pages use.
const id = (n) => `4444444${n}-4444-4444-8444-44444444444${n}`;
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
const person = ({ text, url, mode }, i) => ({
  id: id(i), first_name: text('first_name'), last_name: text('last_name'), username: `ornek${i}`, avatar_url: mode === 'attack' ? url('avatar_url') : null, city: text('city'), country: 'de',
});
const some = (a, make) => (a.mode === 'empty' ? [] : [0, 1, 2].map((i) => make(i)));

export const rpc = {
  bb_search_members: (a) => some(a, (i) => person(a, i)),
  bb_member_stats: () => ({ total: 120, city: 8, germany: 95 }),
  bb_ask_expert: () => ({ id: id(1), charged: 0, credits: 0 }),
  bb_question_pool: (a) => some(a, (i) => ({ id: id(i), category: 'legal', language: 'tr', question: a.text('question'), abibot_answer: a.text('abibot_answer'), is_probono: i === 1, created_at: when(-i) })),
  bb_claim_question: () => null,
  bb_decide_claim: () => null,
  bb_assign_question: () => null,
  bb_answer_question: () => null,
  bb_rate_answer: () => null,
  bb_admin_notify: () => 12,
  bb_renew_listing: () => when(60),
  bb_register_event: () => 'registered',
  bb_cancel_event: () => null,
  bb_event_participants: (a) => some(a, (i) => ({ first_name: a.text('first_name'), last_name: a.text('last_name'), created_at: when(-i) })),
  bb_swap_balance: () => 500,
  bb_swap_request: () => id(1),
  bb_swap_decide: () => null,
  bb_swap_cancel: () => null,
  bb_admin_counts: () => Object.fromEntries(('members new_members_7d posts messages_7d open_reports open_contact open_deletions open_documents open_suggestions open_submissions pending_experts '
    + 'pending_businesses pending_claims pending_events pending_webinars pending_jobs pending_tutors pending_doctors pending_swaps pending_listings open_questions errors_7d').split(' ').map((k, i) => [k, i + 1])),
  bb_admin_reports: (a) => some(a, (i) => ({
    id: id(i), created_at: when(-i), status: 'open', reason: a.text('reason'), details: a.text('details'), target_type: ['post', 'comment', 'listing'][i], target_id: id(i), target_user: id(i),
    target_name: a.text('target_name'), target_text: a.text('target_text'), reporter_id: id(i), reporter_name: a.text('reporter_name'), target_post: i < 2 ? id(i) : null,
  })),
  bb_admin_remove_content: () => ['post-images/a.jpg'],
  bb_admin_documents: (a) => some(a, (i) => ({
    id: id(i), user_id: id(i), first_name: a.text('first_name'), last_name: a.text('last_name'), email: a.text('email'), account_role: 'expert', doc_type: 'other', original_name: a.text('original_name'),
    storage_path: `${id(i)}/a.pdf`, status: 'submitted', created_at: when(-i), verification_deadline: when(3),
  })),
  bb_admin_decide_document: () => null,
  bb_admin_decide_claim: () => null,
  bb_admin_errors: (a) => some(a, (i) => ({ page: '/mahallem.html', message: a.text('message'), place: '/mahallem.html:12', browser: 'Chrome/140', count: 3 + i, last_seen: when(-i) })),
  bb_tax_save: ({ body }) => ({ ...(body.p_set || {}) }),
  bb_log_error: () => null,
  bb_report: () => id(9),
};
