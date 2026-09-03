-- Account deletion fails for any user who has product_learnings or
-- plan_checkpoints rows. Three FKs are the cause.
--
-- THE MECHANISM (it is an ordering bug, not a missing-cascade bug):
--
-- `delete from auth.users` fires ~50 RI cascade triggers. Postgres fires AFTER
-- triggers in NAME order, and RI triggers are named RI_ConstraintTrigger_a_<oid>,
-- so the firing order is constraint creation order:
--
--   1. campaign_plans    cascade  (RI_ConstraintTrigger_a_183524)
--   2. products          cascade  (RI_ConstraintTrigger_a_204916)
--   3. product_learnings cascade  (RI_ConstraintTrigger_a_217393)
--   4. plan_checkpoints  cascade  (RI_ConstraintTrigger_a_217442)
--
-- campaign_plans and products are emptied FIRST. Each of those nested cascade
-- deletes fires its own NO ACTION checks at the end of that nested statement
-- (these constraints are NOT DEFERRABLE, so the check cannot wait for the outer
-- statement to finish). At that moment the product_learnings and
-- plan_checkpoints rows still exist, so the check raises and the whole account
-- deletion aborts.
--
-- Rows 3 and 4 would have cleaned themselves up microseconds later. The data
-- model is fine; only the declared actions are wrong.
--
-- NOT hypothetical. It was latent while both tables were empty, and went live
-- on 2026-09-03 18:47 UTC when the first real analysis run wrote a
-- product_learnings row with plan_id set (hello@nomohaus.com). That user could
-- not delete their own account until this migration ran.
--
-- The writer is analyzeCampaign -> maybeCrystallizeLearnings ->
-- writeProductLearnings, which fires on EVERY campaign analysis, so this would
-- have hit every user who analyzed a campaign.
-- See src/app/api/account/delete/route.js, which calls auth.admin.deleteUser.
--
-- WHY A DIFFERENT ACTION PER TABLE:
--
-- product_learnings is a denormalized snapshot — it keeps its own campaign_id,
-- objective, budget and winning/losing angles. The insight outlives the plan
-- that produced it, and both FK columns are already nullable, so the schema
-- already anticipated a learning with no plan. SET NULL: keep the row, drop the
-- pointer.
--
-- plan_checkpoints.plan_id is NOT NULL. A checkpoint is a scheduled review of a
-- specific plan and means nothing without it, and SET NULL is not even legal
-- against a NOT NULL column. CASCADE.

begin;

-- product_learnings -> campaign_plans
alter table public.product_learnings
  drop constraint product_learnings_plan_id_fkey;
alter table public.product_learnings
  add constraint product_learnings_plan_id_fkey
  foreign key (plan_id) references public.campaign_plans(id) on delete set null;

-- product_learnings -> products
alter table public.product_learnings
  drop constraint product_learnings_product_id_fkey;
alter table public.product_learnings
  add constraint product_learnings_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;

-- plan_checkpoints -> campaign_plans
alter table public.plan_checkpoints
  drop constraint plan_checkpoints_plan_id_fkey;
alter table public.plan_checkpoints
  add constraint plan_checkpoints_plan_id_fkey
  foreign key (plan_id) references public.campaign_plans(id) on delete cascade;

commit;

-- Verification. Must return zero rows: no FK between two tables that both
-- cascade off auth.users may be left blocking, in either direction.
with u_cascade as (
  select c.conrelid as tbl, min(t.tgname) as fires_at
  from pg_constraint c
  join pg_trigger t on t.tgconstraint = c.oid and t.tgrelid = 'auth.users'::regclass
  where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype = 'c'
  group by 1
)
select child.tbl::regclass as child_table, fk.conname,
       fk.confrelid::regclass as parent_table
from pg_constraint fk
join u_cascade child  on child.tbl  = fk.conrelid
join u_cascade parent on parent.tbl = fk.confrelid
where fk.contype = 'f' and fk.confdeltype in ('a', 'r');
