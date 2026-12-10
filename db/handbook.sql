ALTER TABLE desk_policy_versions DROP CONSTRAINT IF EXISTS desk_policy_versions_topic_check;
ALTER TABLE desk_policy_versions ADD CONSTRAINT desk_policy_versions_topic_check
  CHECK (topic IN ('hours', 'closures', 'tuition', 'backup_lunch', 'illness', 'allergies', 'pickup', 'tours', 'discounts', 'handbook'));

CREATE OR REPLACE FUNCTION desk_seed_handbook(workspace uuid, center uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  INSERT INTO desk_policy_versions (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
  SELECT workspace, center, chapters.id, 1, chapters.title, chapters.body, 'parent', 'handbook', '2026-01-01'
  FROM (VALUES
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Learning, routines, and transitions', $chapter$# Learning, routines, and transitions

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Our approach

Children learn by playing, exploring, asking questions, making choices, and building relationships. Teachers plan age-appropriate experiences while responding to children's interests, abilities, cultures, languages, and individual rates of development. Activities may include books and stories, art, music, pretend play, blocks, sensory exploration, conversation, problem solving, and movement.

The program supports social and emotional development, communication and early literacy, thinking and early math, physical skills, creativity, and growing independence. Teachers observe and document learning, share progress with families, and use family input when planning. Observations and screening discussions help identify strengths and possible support needs; they are not a diagnosis.

## The daily routine

A classroom day may include arrival and a welcome, meals or snacks, group and individual activities, indoor and outdoor play, handwashing and toileting, rest, and departure. Activities and timing vary with children's needs and classroom arrangements. Ask the classroom team for its current schedule; the sequence above is not a timetable or a promise of specific meals.

Children should wear comfortable clothing and footwear suitable for active play and changing weather. Outdoor opportunities are part of the day when conditions permit. Discuss any individual participation needs with staff.

## Rest

Children have an opportunity for quiet rest. Children who do not sleep may have quiet activities after an appropriate rest period. Families and teachers should discuss individual needs and classroom bedding arrangements. Send a small labeled blanket in a bag and ask staff about storage and laundering. Infant sleep arrangements and supplies must be confirmed with staff; do not assume preschool bedding is appropriate for infants.

## Celebrations and field trips

Teachers respect family traditions and preferences when planning celebrations. Families may share ideas or discuss whether and how their child participates. Arrange any food or treats with teachers in advance; see [meals and health](04-meals-and-health.md).

Staff notify families in advance about an off-site activity and obtain appropriate permission before a child participates, including for walking trips. The notice should explain the destination, activity, supervision, transportation, timing, and what to bring. Families should tell staff promptly if a child will not participate so that available alternative arrangements can be discussed. Do not assume transportation or an alternative placement is available until staff confirms it.

## Starting and changing classrooms

Before the first day, families and staff discuss classroom routines, supplies, the child's interests, and any support needs. A gradual introduction can help a child become familiar with teachers and the classroom. When a child moves to another classroom, staff and family can plan visits and share relevant information with the receiving teacher. Teachers can also discuss preparation for the next educational setting with families.
$chapter$),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Family partnership and communication', $chapter$# Family partnership and communication

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Working together

Families know their children best. Share relevant routines, interests, cultural preferences, strengths, and concerns with the classroom team through the center's approved private process. Teachers share classroom experiences and observations and welcome family input about learning goals. Families may request a conference when a longer or private discussion is needed.

Conferences may include a review of work samples, observations, development, goals, and strategies to support learning at home and at school. Children develop at different rates; families and teachers can discuss questions and possible referrals without treating an observation as a diagnosis. Staff should confirm the schedule and format of conferences and any screening or assessment before presenting them as requirements.

## Participation and visits

Families may ask about volunteering, sharing a skill or story, joining a classroom event, helping plan an activity, or participating in a trip. Discuss timing, visitor check-in, supervision, and any requirements with staff before visiting or volunteering. Staff should communicate opportunities through the center's approved channels. The frequency of conferences, meetings, workshops, and any home visits has not been established.

## Staying informed

Staff may share classroom news, learning activities, calendar reminders, menus, health notices, and program announcements through the center's approved channels. Families should tell staff promptly when information necessary to reach them or an authorized emergency contact changes. Ask the center which communication methods it uses and how to receive updates.

## Privacy and photographs

Staff and families should respect the privacy of children, families, and staff. Do not share another child's information or photographs without appropriate authorization. Ask staff about the center's photograph, video, classroom display, and media consent process and the choices available to families. A visitor or family event does not by itself grant permission to publish images.

## Questions, feedback, and concerns

1. Raise the question or concern with the classroom teacher or person responsible for the activity. Request a private meeting when appropriate.
2. If the concern is unresolved or cannot be discussed with that person, contact center management and explain what has happened and what help is needed.
3. Ask management how the concern will be documented, who will review it, and when to expect a response. If it remains unresolved, ask for the next step in the center's grievance process.

Staff should respond respectfully and protect privacy as appropriate. A final grievance procedure, escalation contact, and response timelines still need staff approval. Confidentiality does not prevent disclosures required by applicable law or emergency procedures.
$chapter$),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Enrollment, attendance, arrival, and pickup', $chapter$# Enrollment, attendance, arrival, and pickup

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Enrollment and orientation

Before enrollment, families should ask about available programs, eligibility, openings, the fee schedule, and the proposed start date. Staff explain the forms, agreements, authorizations, emergency contacts, health documentation, and orientation needed before attendance. Families should receive the handbook and have an opportunity to ask questions. Staff must confirm which documents are required; do not submit real records through the demo chat.

At orientation, families and teachers can review the daily routine, arrival and pickup, supplies, communication, meals, health, emergency procedures, and any individual support plan. Families should tell staff about changes that affect enrollment records or emergency arrangements using the center's approved process.

Program age limits, enrollment priority, required forms, subsidy terms, and any screening requirements are not specified in this handbook. No place or start date is guaranteed until staff confirms it.

## Attendance and absences

Regular attendance helps children participate in classroom routines. Contact staff if a child will be absent, arrive late, leave early, or be away for an extended period. For illness, follow the general policy in [meals and health](04-meals-and-health.md) and contact staff about the child's circumstances. Ask staff about attendance expectations, planned vacations, and how to withdraw; this handbook does not set an automatic disenrollment period.

## Arrival and departure

An adult accompanies the child to and from the classroom, signs the child in and out according to the center's process, records the required time, and informs a teacher when the child arrives or leaves. Follow this process for departures and returns during the day as well. Help children wash their hands on arrival and departure and follow any individual toileting plan discussed with staff.

## Authorized pickup and custody

Keep the authorized pickup and emergency contact lists current using the center's approved process. Arrange pickup changes with staff in advance. Staff verify authorization and identity under the center's process; ask staff what identification is needed. Emergency contact status alone should not be assumed to authorize release.

Give relevant custody or court documents directly to authorized staff, who will review applicable documents and center procedures. Changes must be communicated promptly through the approved process. The front desk chat cannot verify identity, interpret an order, change a pickup list, or authorize release.

## Delays and withdrawal

If arrival or pickup will be late, contact staff as soon as possible. If a child remains after closing, staff should use the center's approved emergency-contact and escalation process. The applicable deadline, fee, and escalation procedure require approval; do not infer them from another provider's rules.

When a family wishes to withdraw or change programs, contact staff about notice, records, balances, availability, and transition arrangements. If a serious or ongoing concern affects enrollment, staff should meet with the family, document the concern, discuss support and next steps, and provide any decision in writing under the approved process. Grounds, notice, and review rights require a separate approved policy.
$chapter$),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'Meals, health, and medication', $chapter$# Meals, health, and medication

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Meals and backup lunch

Little Oaks offers backup lunch on open days. Ask the front desk for the published price and the menu for the requested date. A menu can change by date; confirm that the center is open and that a current menu exists. The handbook does not establish what other meals or snacks are provided.

Ask the classroom team before sending outside food or a birthday treat. Discuss ingredients, labels, storage, and classroom arrangements in advance. Teachers can help families consider inclusive ways to celebrate. Families should avoid distributing invitations at school when only some classmates are invited.

## Allergies and dietary needs

Discuss allergies, dietary accommodations, religious or cultural needs, and any required documentation directly with staff through the approved private process. Staff and families should agree on the individual plan, including food handling and communication with any meal provider. A menu or ingredient listing does not establish that food is safe for a particular child; the front desk must not guarantee allergy safety.

For infants, ask staff about feeding schedules, breast milk or formula, labeling, storage, and supplies before the first day. Individual feeding arrangements must be confirmed with the classroom team.

## Illness and return

The existing fictional Little Oaks illness policy requires a **24-hour fever-free period**. Contact staff for questions about return to care or a policy exception. The front desk can explain this general rule but cannot diagnose illness or clear a particular child to attend.

Notify staff if a child is ill or will be absent. If a child becomes ill at the center, staff should contact the family and explain the pickup and return process. Families should discuss symptoms, exposure to a communicable disease, any requested documentation, and individual circumstances directly with staff. Do not assume that the fever rule resolves every symptom or exposure.

The center still needs approved rules for fever measurement, whether the fever-free period must be without fever-reducing medication, vomiting, diarrhea, rashes, infections, antibiotics, and documentation for return. These details are not established by this handbook. Staff should also establish how families are notified of a communicable-disease exposure while respecting privacy.

## Health records and medication

Ask staff what health, immunization, exemption, and emergency information is required and how updates should be submitted securely. Requirements and exemptions depend on applicable rules and the center's approved process; this handbook does not establish a legal exemption or collection process.

Before sending any medicine or topical product, ask staff whether it can be administered and what written authorization, labeling, original packaging, dosage instructions, and training are required. Give approved products directly to staff for secure storage rather than leaving them accessible in a child's bag or cubby. Staff should document administration using the approved process and return expired items. No dosing, authorization duration, or medication eligibility is established here.

## Hygiene and sun protection

Families and teachers support handwashing at arrival, departure, before meals, after toileting, and when otherwise needed. Ask staff about sun protection, hats, clothing, sunscreen permissions, and how to provide a labeled product. Report a suspected reaction to staff. Individual medical decisions belong with the family, staff, and appropriate health professionals.
$chapter$),
    ('00000000-0000-4000-8000-000000000005'::uuid, 'Safety and emergencies', $chapter$# Safety and emergencies

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Supervision and safe arrival

Staff supervise children indoors and outdoors, check attendance during the day and transitions, and use the center's approved procedures for classroom and off-site activities. Families should accompany children during arrival and departure and notify staff when transferring responsibility. Children should not be left unattended in vehicles or parking areas. Families are responsible for appropriate vehicle restraints under applicable requirements.

## Emergency contacts

Keep emergency contact information current through the center's approved process. If staff cannot reach a parent or guardian, they use the designated contacts according to the child's records and the center's procedure. Contact designation and pickup authorization are separate questions; staff must verify release authorization.

## Injury or sudden illness

Staff respond to injuries using their training and the center's emergency plan, obtain emergency assistance when needed, and notify a parent or emergency contact. Staff document incidents and share the report through the approved process. Families should ask how they will receive reports and how emergency medical authorization is handled. For an immediate emergency, call your local emergency number.

## Evacuation, shelter, and closure

Staff follow the center's emergency plan for fire, severe weather, dangerous conditions, utility failure, and other disruptions. The response may include evacuation, sheltering, or a temporary closure. Staff notify families using the approved communication method and provide pickup instructions when it is safe to do so. Families should follow staff and emergency responder directions and keep access routes clear.

During a lockdown, entry and exit may be restricted until staff or emergency responders say it is safe. Communication may be delayed. Ask staff in advance how the center communicates changes and where families should seek verified updates. The center must approve its location-specific plans, reunification process, and notification methods.

## Missing child and safeguarding

Staff maintain attendance and respond immediately if a child cannot be located, following the center's emergency plan. The response includes a prompt search, emergency assistance as appropriate, and family and management notification. Staff follow applicable reporting obligations and the approved procedure for suspected abuse or neglect; confidentiality does not prevent legally required reporting.

## Environment

Ask staff about the center's procedures for visitors, pets, pest control, smoking and vaping, and other environmental risks. Staff must establish and approve the specific rules and emergency procedures for the center.
$chapter$),
    ('00000000-0000-4000-8000-000000000006'::uuid, 'Belongings, inclusion, and guidance', $chapter$# Belongings, inclusion, and guidance

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Clothing and supplies

Pack a labeled change of clothes, a labeled water bottle, and a bag for soiled clothing. Include socks and underwear if your child uses them. Replace clothing sent home and adjust spare clothing for the weather and the child's size. Choose clothing a child can manage as independently as possible and footwear suited to active play.

Ask the classroom team about diapers, wipes, and other supplies before the first day. For rest, send a small labeled blanket in a bag and ask about storage and laundering. Infant sleep supplies must be discussed with staff separately.

## Personal items

Check with the classroom team before sending toys, comfort items, books, food, or other belongings. Personal items can be misplaced or damaged; label approved items and check with staff about lost belongings. Ask about classroom sharing activities and return center materials that are accidentally taken home. Staff should confirm any restrictions on toy weapons, jewelry, cosmetics, or other items for the center.

## Inclusion and individual support

Families and teachers work together so children can participate in classroom activities to the greatest extent appropriate. Discuss individual needs, accommodations, transitions, communication preferences, and existing support plans privately with staff. With appropriate authorization, staff can coordinate with relevant providers or educational teams. Ask staff how plans will be reviewed and updated. This handbook does not promise a specific service or determine eligibility.

## Toilet learning

Families and teachers agree on a supportive, consistent approach based on the child's development and individual needs. Discuss signs of readiness, clothing, supplies, reminders, assistance, handwashing, and how home and classroom will communicate. Send sufficient spare clothing and replenish supplies when requested.

Accidents are handled respectfully. Staff assist with changing and hygiene according to the child's needs and the center's procedures, place soiled clothing in a bag for the family, and clean the changing area. Families and teachers can review progress and adjust the plan together. Ask staff about any individual accommodation; do not assume a child must meet a particular toilet-learning milestone to enroll.

## Positive guidance

Teachers help children build self-control and relationships through clear, consistent expectations, developmentally appropriate choices, redirection, recognition of positive behavior, and support in naming feelings and resolving conflicts. Staff consider what may be contributing to a behavior and communicate with families about continuing concerns.

Physical punishment, humiliation or threats, withholding food, rest or bathroom opportunities, and unsupervised isolation are prohibited. When behavior creates an ongoing safety concern, staff and family should meet to understand the situation and discuss supports, appropriate specialists, a plan, and follow-up. Any physical intervention, restriction, or enrollment decision requires a separately approved policy and applicable safeguards; this handbook does not authorize restraint.
$chapter$),
    ('00000000-0000-4000-8000-000000000007'::uuid, 'Tuition, calendar, tours, and decisions', $chapter$# Tuition, calendar, tours, and decisions

**Status:** Published fictional demo handbook. See the [handbook index](../FAMILY-HANDBOOK.md).

## Tuition and payments

Tuition is published by program. When asking about tuition, provide the program and, if relevant, the intended start date. Staff should explain the applicable published rate, payment schedule, payment methods, late fees, refunds, and any subsidy arrangements before enrollment. This handbook does not establish those terms, a sibling discount, or whether fees apply during an absence or closure.

## Hours and closures

Use the published center hours and calendar for the relevant date. For a holiday or closure question, provide the date or holiday and year. A missing closure entry does not establish that the center is open if calendar coverage is unknown. Ask staff how families will be notified of weather, emergency, and scheduled closures and what arrangements apply to payments.

## Tours

Tour availability depends on the requested date. The front desk can show an available simulated appointment with its date, time, and time zone. A simulated booking requires explicit confirmation and a fresh availability check. It is a demo action, not a real appointment.

## Information not specified

The following details are not established in this handbook:

- Program ages, eligibility, enrollment documents, start and withdrawal procedures, and enrollment review.
- Hours, dates of closure, emergency notifications, and calendar coverage.
- Tuition, due dates, payment methods, discounts, subsidies, refunds, absence and closure charges, and late-pickup fees.
- Authorized pickup verification, custody-document handling, late-pickup escalation, visitor access, and family grievance process.
- Meals and snacks, outside food, dietary accommodations, infant feeding, and allergy procedures.
- Illness exclusions and return criteria beyond the 24-hour fever-free rule in [meals and health](04-meals-and-health.md), health documentation, medication and sunscreen procedures, and communicable-disease notices.
- Supervision, emergency response and reunification, reporting, field-trip consent, transportation, and any animal or environmental rules.
- Conference frequency, assessments, classroom schedules, safe sleep, accommodations, behavior response, and applicable individual support processes.

Do not answer an unresolved question as if a decision has already been made. Refer the question to staff.
$chapter$)
  ) AS chapters(id, title, body)
  WHERE NOT EXISTS (SELECT 1 FROM desk_policy_versions p
    WHERE (p.workspace_id, p.center_id, p.policy_id) = (workspace, center, chapters.id));
  INSERT INTO desk_policy_versions (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
  SELECT workspace, center, p.policy_id, 2, p.title,
    CASE p.policy_id
      WHEN '00000000-0000-4000-8000-000000000001'::uuid THEN replace(p.body,
        'Activities and timing vary with children''s needs and classroom arrangements. Ask the classroom team for its current schedule; the sequence above is not a timetable or a promise of specific meals.',
        'In the fictional preschool schedule, lunch begins at 11:30 a.m. and rest begins at 1:00 p.m. Pacific time. Other activities and timing vary with children''s needs and classroom arrangements. Ask the classroom team about the current schedule and specific meals.')
      ELSE replace(p.body, 'Conference frequency, assessments, classroom schedules, safe sleep',
        'Conference frequency, assessments, classroom schedule details beyond the published lunch and rest times, safe sleep')
    END, p.audience, p.topic, '2026-01-01'
  FROM desk_policy_versions p
  WHERE (p.workspace_id, p.center_id, p.version, p.topic) = (workspace, center, 1, 'handbook')
    AND p.policy_id IN ('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000007'::uuid)
    AND NOT EXISTS (SELECT 1 FROM desk_policy_versions newer WHERE
      (newer.workspace_id, newer.center_id, newer.policy_id) = (workspace, center, p.policy_id) AND newer.version > 1)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION desk_seed_handbook_on_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  PERFORM desk_seed_handbook(NEW.id, NEW.center_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER desk_seed_handbook_after_insert
AFTER INSERT ON desk_workspaces FOR EACH ROW EXECUTE FUNCTION desk_seed_handbook_on_insert();
SELECT desk_seed_handbook(id, center_id) FROM desk_workspaces;
