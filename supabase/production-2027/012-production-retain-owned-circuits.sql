-- Retain the existing owner-only picker for legacy saved circuits alongside
-- the moderated catalog. The publication path still requires a Track Trace scan.
begin;
set local lock_timeout='5s';
select onlyfast_private.assert_billing2027_production();

do $patch$
declare body text;
begin
  body:=pg_get_functiondef('onlyfast_private.search_community_2027(text,integer,text)'::regprocedure);
  if position('where m.source=''onlyfast_track_trace_2027'' and m.is_active' in body)=0
    or position('''can_select'',onlyfast_private.community_2027_selectable(m)' in body)=0 then
    raise exception 'Community picker source changed';
  end if;
  body:=replace(body,'where m.source=''onlyfast_track_trace_2027'' and m.is_active','where m.is_active');
  body:=replace(body,'''can_select'',onlyfast_private.community_2027_selectable(m)',
    '''can_submit'',m.user_id=auth.uid() and m.source=''onlyfast_track_trace_2027'' and m.publication_status=''private'',
      ''can_select'',case when m.user_id=auth.uid() and m.source is distinct from ''onlyfast_track_trace_2027''
      then case when jsonb_typeof(m.start_finish_path)=''array'' then jsonb_array_length(m.start_finish_path)>=2 else false end
      else onlyfast_private.community_2027_selectable(m) end');
  execute body;
end;
$patch$;

notify pgrst,'reload schema';
commit;
