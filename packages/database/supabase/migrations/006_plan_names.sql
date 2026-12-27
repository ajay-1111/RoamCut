-- RoamCut. Author: Ajay Reddy Gopu
-- New plan names. They get their own file because Postgres cannot use a new value
-- in the same transaction that adds it.
alter type public.subscription_tier rename value 'PRO' to 'STUDIO';
alter type public.subscription_tier add value 'STARTER';
alter type public.subscription_tier add value 'CREATOR';
alter type public.payment_purpose rename value 'PRO' to 'PLAN';
alter type public.payment_purpose add value 'EXTRA';
