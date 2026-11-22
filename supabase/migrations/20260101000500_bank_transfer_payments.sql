alter type public.payment_gateway add value if not exists 'bank_transfer';

create policy "subscriptions_select_personal_lecturer" on public.subscriptions
  for select using (
    public.current_app_role() = 'lecturer'
    and institution_id = public.current_institution_id()
    and exists (
      select 1 from public.institutions i
      where i.id = institution_id and i.is_personal_workspace = true
    )
  );

create policy "payments_select_personal_lecturer" on public.payments
  for select using (
    public.current_app_role() = 'lecturer'
    and institution_id = public.current_institution_id()
    and exists (
      select 1 from public.institutions i
      where i.id = institution_id and i.is_personal_workspace = true
    )
  );
