import LockedFeatureNotice from './LockedFeatureNotice';
import { trackEvent } from '@/lib/analytics';
import { setupClassLabel } from '@/lib/setupLibrary';
import CustomCarSetupForm, { useCustomCarTemplate } from './CustomCarSheet';
import { CUSTOM_CAR, CUSTOM_SHEET_KEY, customSheetFromRow, readCustomSheet, snapshotCustomSheet, emptyCustomSheet } from '@/lib/customCar';
import React, { useState, useEffect, useCallback, useId, useRef } from 'react';
import { areSetupSheetsCompatible, isDevelopmentClass } from '@/lib/setupLibrary';
import { canAccessSetupClass } from '@/lib/setupLibraryAccess';
import { buildLibraryCustomFields, libraryFieldsFromRow } from '@/lib/setupLibraryStorage';
import { isOffroadClass, restoreOffroadCustomFields, TROPHY_TRUCK } from '@/lib/offroadRally';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';
import ChassisSetupForm from './ChassisSetupForm';
import CustomFieldManager, { CustomField } from './CustomFieldManager';
import { getEffectiveTier, readMembership, checkSavePermission } from '@/lib/membership';
import { useTestingAccountAccess, testingClassReadOnly } from '@/hooks/useTestingAccountAccess';

interface CreateBaseSetupViewProps {
  user: User | null;
  selectedCar: string;
  onSignInClick: () => void;
  customFields: CustomField[];
  onCustomFieldsChange: (fields: CustomField[]) => void;
  onTemplatesChange?: () => void;
  initialTemplate?: any | null;
}

interface BaseTemplateState {
  [key: string]: string;
}

const emptyTemplate = (): BaseTemplateState => ({
  setup_name: '',
  raceClass: '',
  cross_weight: '',
  toe: '',
  toe_direction: '',
  front_ride_height: '',
  rear_ride_height: '',
  stagger: '',
  rf_caster: '', rf_camber: '', rf_pressure: '', rf_shock: '', rf_spring: '', rf_wheel_offset: '', rf_cw_turns: '',
  lf_caster: '', lf_camber: '', lf_pressure: '', lf_shock: '', lf_spring: '', lf_wheel_offset: '', lf_cw_turns: '',
  lr_tire_size: '', lr_pressure: '', lr_shock: '', lr_spring: '', lr_wheel_offset: '', lr_cw_turns: '',
  rr_tire_size: '', rr_pressure: '', rr_shock: '', rr_spring: '', rr_wheel_offset: '', rr_cw_turns: '',
  lr_trailing_arm: '', rr_trailing_arm: '',
  third_link: '', panhard_bar: '', gear_ratio: '',
  notes: '',
  top_wing_angle: '', top_wing_offset: '', nose_wing_angle: '',
  side_boards: '', nerf_bar_height: '',
  front_sprocket: '', rear_sprocket: '', chain_tension: '',
  front_axle: '', fuel_mixture: '', bumper_height: '',
  total_weight: '', left_side_pct: '', rear_weight_pct: '',
  lead_location: '', lead_weight: '',
  // Unused in this view but required by the form type
  trackName: '', raceDate: '', trackCondition: '',
  latitude: '', longitude: '', temperature: '', humidity: '', windSpeed: '', windDirection: '',
  entry_handling: '', mid_handling: '', exit_handling: '',
  session_fastest_lap: '', session_slowest_lap: '',
});

const STORAGE_KEY = 'onlyfast_base_template_draft_v1';

const CreateBaseSetupView: React.FC<CreateBaseSetupViewProps> = ({
  user, selectedCar, onSignInClick, customFields, onCustomFieldsChange, onTemplatesChange, initialTemplate,
}) => {
  const { template: customCarTemplate } = useCustomCarTemplate();
  const storageKey = isOffroadClass(selectedCar) ? STORAGE_KEY + ':' + user?.id + ':' + selectedCar : STORAGE_KEY;
  const prefix = useId();
  const [template, setTemplate] = useState<BaseTemplateState>(emptyTemplate());
  const [templates, setTemplates] = useState<any[]>([]);
  const compatibleTemplates = templates.filter(t => canAccessSetupClass(t.race_class) && areSetupSheetsCompatible(t.race_class, selectedCar));
  const [editingId, setEditingId] = useState<string | null>(null);
  const phase2 = supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
  const accountAccess = useTestingAccountAccess(user?.id);
  const [editAccess, setEditAccess] = useState<{ id: string; editable: boolean; readable: boolean } | null>(null);
  const [permissionRevision, setPermissionRevision] = useState(0);
  useEffect(() => { const update = () => setPermissionRevision(v => v + 1); window.addEventListener('membership-updated', update); return () => window.removeEventListener('membership-updated', update); }, []);
  useEffect(() => {
    setEditAccess(null); if (!phase2 || !editingId) return;
    let active = true;
    void supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: editingId }).then(({ data, error }) => {
      if (active) setEditAccess({ id: editingId, editable: !error && data?.editable === true, readable: !error && data?.readable === true });
    });
    return () => { active = false; };
  }, [phase2, editingId, user?.id, permissionRevision]);
  const readOnly = phase2 && (testingClassReadOnly(accountAccess, template.raceClass || selectedCar) ||
    Boolean(editingId && (editAccess?.id !== editingId || !editAccess?.editable)));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [copySourceId, setCopySourceId] = useState('');
  const [renameTarget, setRenameTarget] = useState<any | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState('');
  const previousClass = useRef(selectedCar);

  // Load draft from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey) ?? (selectedCar === TROPHY_TRUCK ? localStorage.getItem(STORAGE_KEY) : null);
      if (raw) {
        const parsed = JSON.parse(raw);
        const draftClass = parsed.template?.raceClass;
        if (getEffectiveTier(readMembership(user?.user_metadata || {})) !== 'team' && draftClass && draftClass.trim().toLowerCase() !== selectedCar.trim().toLowerCase()) throw new Error('Inactive vehicle');
        if (!canAccessSetupClass(draftClass) || !areSetupSheetsCompatible(draftClass, selectedCar)) throw new Error('Different sheet type');
        if ((selectedCar === CUSTOM_CAR || draftClass === CUSTOM_CAR) && draftClass !== selectedCar) throw new Error('Different sheet type');
        if (parsed.template) setTemplate({ ...emptyTemplate(), ...parsed.template });
        if (parsed.editingId) setEditingId(parsed.editingId);
      }
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      if (!isOffroadClass(selectedCar) || template.raceClass === selectedCar) {
        localStorage.setItem(storageKey, JSON.stringify({ template, editingId }));
      }
    } catch {}
  }, [template, editingId, loaded, selectedCar, storageKey]);

  // Sync race class
  useEffect(() => {
    if (!loaded) return;
    if (previousClass.current !== selectedCar && (isDevelopmentClass(previousClass.current) || isDevelopmentClass(selectedCar))) {
      previousClass.current = selectedCar;
      setTemplate({ ...emptyTemplate(), raceClass: selectedCar });
      setEditingId(null);
      setCopySourceId('');
      return;
    }
    previousClass.current = selectedCar;
    if (selectedCar && !template.raceClass) {
      setTemplate(prev => ({ ...prev, raceClass: selectedCar }));
    }
  }, [selectedCar, loaded, template.raceClass]);

  const fetchTemplates = useCallback(async () => {
    if (!user) return;
    try {
      const { data: canonical } = await supabase
        .from('race_setups')
        .select('*')
        .eq('user_id', user.id)
        .eq('setup_type', 'base_template')
        .order('created_at', { ascending: false });
      const { data: legacy } = await supabase
        .from('race_setups')
        .select('*')
        .eq('user_id', user.id)
        .ilike('setup_name', '[BASE TEMPLATE]%')
        .order('created_at', { ascending: false });
      const byId = new Map<string, any>();
      [...(canonical || []), ...(legacy || [])].forEach(row => byId.set(row.id, row));
      if (phase2) {
        const summaries = await supabase.rpc('list_user_setup_summaries');
        const accessById = new Map((!summaries.error && Array.isArray(summaries.data) ? summaries.data : []).map((row: any) => [row.id, row.access]));
        setTemplates([...byId.values()].map(row => ({ ...row, access: accessById.get(row.id) })));
      } else setTemplates([...byId.values()]);
    } catch {}
  }, [user, phase2, permissionRevision]);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  const handleChange = useCallback((field: string, value: string) => {
    if (readOnly) return;
    setTemplate(prev => ({ ...prev, [field]: value }));
  }, [readOnly]);

  const buildPayload = (s: BaseTemplateState) => {
    if (!canAccessSetupClass(s.raceClass || selectedCar)) throw new Error('This setup class is available only to the OnlyFast test account.');
    if ((s.raceClass || selectedCar) === CUSTOM_CAR && readCustomSheet(s[CUSTOM_SHEET_KEY])?.sections.some(section => section.fields.some(f => !f.label.trim()))) {
      throw new Error('Give every Custom Car field a name before saving.');
    }
    const customFieldData: Record<string, string> = {};
    customFields.forEach(f => {
      const val = s[`custom_${f.id}`];
      if (val) customFieldData[f.name] = val;
    });
    return {
      user_id: user!.id,
      setup_type: 'base_template',
      setup_name: s.setup_name || 'Untitled Base Template',
      track_name: '',
      race_date: new Date().toISOString().split('T')[0],
      race_class: s.raceClass || selectedCar || '',
      cross_weight: s.cross_weight ? parseFloat(s.cross_weight) : null,
      toe: s.toe || null,
      toe_direction: s.toe_direction || null,
      front_ride_height: s.front_ride_height || null,
      rear_ride_height: s.rear_ride_height || null,
      stagger: s.stagger ? parseFloat(s.stagger) : null,
      rf_pressure: s.rf_pressure ? parseFloat(s.rf_pressure) : null,
      rf_shock: s.rf_shock || null,
      rf_spring: s.rf_spring || null,
      rf_caster: s.rf_caster ? parseFloat(s.rf_caster) : null,
      rf_camber: s.rf_camber ? parseFloat(s.rf_camber) : null,
      rf_wheel_offset: s.rf_wheel_offset || null,
      rf_cw_turns: s.rf_cw_turns || null,
      lf_pressure: s.lf_pressure ? parseFloat(s.lf_pressure) : null,
      lf_shock: s.lf_shock || null,
      lf_spring: s.lf_spring || null,
      lf_caster: s.lf_caster ? parseFloat(s.lf_caster) : null,
      lf_camber: s.lf_camber ? parseFloat(s.lf_camber) : null,
      lf_wheel_offset: s.lf_wheel_offset || null,
      lf_cw_turns: s.lf_cw_turns || null,
      lr_tire_size: s.lr_tire_size || null,
      lr_pressure: s.lr_pressure ? parseFloat(s.lr_pressure) : null,
      lr_shock: s.lr_shock || null,
      lr_spring: s.lr_spring || null,
      lr_wheel_offset: s.lr_wheel_offset || null,
      lr_cw_turns: s.lr_cw_turns || null,
      rr_tire_size: s.rr_tire_size || null,
      rr_pressure: s.rr_pressure ? parseFloat(s.rr_pressure) : null,
      rr_shock: s.rr_shock || null,
      rr_spring: s.rr_spring || null,
      rr_wheel_offset: s.rr_wheel_offset || null,
      rr_cw_turns: s.rr_cw_turns || null,
      lr_trailing_arm: s.lr_trailing_arm ? parseFloat(s.lr_trailing_arm) : null,
      rr_trailing_arm: s.rr_trailing_arm ? parseFloat(s.rr_trailing_arm) : null,
      third_link: s.third_link || null,
      panhard_bar: s.panhard_bar || null,
      gear_ratio: s.gear_ratio || null,
      custom_fields: (s.raceClass || selectedCar) === CUSTOM_CAR
        ? { [CUSTOM_SHEET_KEY]: readCustomSheet(s[CUSTOM_SHEET_KEY]) || snapshotCustomSheet(customCarTemplate || emptyCustomSheet()) }
        : isDevelopmentClass(s.raceClass || selectedCar)
          ? buildLibraryCustomFields(s.raceClass || selectedCar, s, customFieldData)
          : Object.keys(customFieldData).length > 0 ? customFieldData : null,
      notes: s.notes || null,
    };
  };

  const dbWrite = async (payload: any, id: string | null) => {
    let p = { ...payload };
    if (id) delete p.user_id;
    for (let i = 0; i < 6; i++) {
      const q = id
        ? supabase.from('race_setups').update(p).eq('id', id).select().single()
        : supabase.from('race_setups').insert(p).select().single();
      const { data, error } = await q;
      if (!error) return data;
      const match = error.message?.match(/column\s+"?(\w+)"?/i);
      if (match && match[1] && p[match[1]] !== undefined) {
        if (match[1] === 'custom_fields' && (payload.race_class === CUSTOM_CAR || isDevelopmentClass(payload.race_class))) throw error;
        const { [match[1]]: _, ...rest } = p;
        p = rest;
        continue;
      }
      // If setup_type check constraint rejects 'base_template', fall back to 'base'
      if (error.message?.toLowerCase().includes('check') && p.setup_type === 'base_template') {
        p.setup_type = 'base';
        p.setup_name = `[BASE TEMPLATE] ${p.setup_name}`;
        continue;
      }
      throw error;
    }
    throw new Error('Unable to save (schema mismatch).');
  };

  const handleSave = async () => {
    if (readOnly) { setMessage('This base setup is read-only. Its saved values remain available.'); return; }
    if (!user) { onSignInClick(); return; }
    if (!template.setup_name.trim()) {
      setMessage('Please give this base template a name.');
      setTimeout(() => setMessage(''), 3000);
      return;
    }

    // CENTRALIZED TIER ENFORCEMENT (base templates). The car-type lock must look
    // at EVERY car type this user has saved — base templates AND race-weekend
    // setups (base/heat/main). Pulling car types only from `templates` was the
    // bug that let a Pro user lock one car type via a race weekend, then save a
    // base template for a *different* car type. Experimental full-access / admin resolve to
    // 'team' here → unlimited, so they pass automatically.
    const tier = getEffectiveTier(readMembership(user.user_metadata || {}));
    if (tier !== 'team' && tier !== 'factory') {
      const newCarType = template.raceClass || selectedCar || '';
      // Gather all existing car types across every saved row for this user.
      let existingCarTypes: string[] = [];
      let baseCount = templates.filter(t => String(t.race_class || "").trim().toLowerCase() === selectedCar.trim().toLowerCase()).length;
      try {
        if (tier === 'sportsman') {
          const { data, error } = await supabase.rpc('list_user_setup_summaries');
          if (error || !Array.isArray(data)) throw error || new Error('Setup summary unavailable');
          baseCount = data.filter((row: any) => !row.archived_at && (row.setup_type === 'base_template' || String(row.setup_name || '').startsWith('[BASE TEMPLATE]'))).length;
        }
        const { data: allRows } = await supabase
          .from('race_setups')
          .select('race_class')
          .eq('user_id', user.id)
          .limit(300);
        existingCarTypes = Array.from(
          new Set(
            (allRows || [])
              .map((r: any) => (r.race_class || '').trim())
              .filter(Boolean)
          )
        );
      } catch {
        setMessage('Could not verify your saved car classes. Please try again.');
        setTimeout(() => setMessage(''), 5000);
        return;
      }

      const perm = checkSavePermission({
        activeCarType: selectedCar,
        tier,
        kind: 'base_template',
        isExistingSave: !!editingId,
        existingRaceWeekendCount: 0,
        existingBaseSetupCount: baseCount,
        existingCarTypes,
        newCarType,
      });
      if (!perm.allowed) {
        setMessage(perm.upgradeText);
        setTimeout(() => setMessage(''), 8000);
        return;
      }
    }


    setSaving(true);
    setMessage('');

    try {
      const payload = buildPayload(template);
      const result = await dbWrite(payload, editingId);
      trackEvent('race_setup_saved', { car_class: template.raceClass || selectedCar });
      trackEvent(editingId ? 'race_setup_updated' : 'race_setup_created', { car_class: template.raceClass || selectedCar });
      setEditingId(result.id);
      setMessage(editingId ? `Updated "${template.setup_name}"` : `Saved "${template.setup_name}"`);
      setTimeout(() => setMessage(''), 3000);
      fetchTemplates();
      onTemplatesChange?.();
    } catch (err: any) {
      setMessage('Error: ' + (err.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const loadTemplateIntoState = (t: any): BaseTemplateState => ({
    ...emptyTemplate(),
    setup_name: (t.setup_name || '').replace(/^\[BASE TEMPLATE\]\s*/, ''),
    raceClass: t.race_class || '',
    [CUSTOM_SHEET_KEY]: customSheetFromRow(t),
    cross_weight: t.cross_weight?.toString() || '',
    toe: t.toe || '',
    toe_direction: t.toe_direction || '',
    front_ride_height: t.front_ride_height?.toString() || '',
    rear_ride_height: t.rear_ride_height?.toString() || '',
    stagger: t.stagger?.toString() || '',
    rf_caster: t.rf_caster?.toString() || '',
    rf_camber: t.rf_camber?.toString() || '',
    rf_pressure: t.rf_pressure?.toString() || '',
    rf_shock: t.rf_shock || '',
    rf_spring: t.rf_spring?.toString() || '',
    rf_wheel_offset: t.rf_wheel_offset || '',
    rf_cw_turns: t.rf_cw_turns || '',
    lf_caster: t.lf_caster?.toString() || '',
    lf_camber: t.lf_camber?.toString() || '',
    lf_pressure: t.lf_pressure?.toString() || '',
    lf_shock: t.lf_shock || '',
    lf_spring: t.lf_spring?.toString() || '',
    lf_wheel_offset: t.lf_wheel_offset || '',
    lf_cw_turns: t.lf_cw_turns || '',
    lr_tire_size: t.lr_tire_size || '',
    lr_pressure: t.lr_pressure?.toString() || '',
    lr_shock: t.lr_shock || '',
    lr_spring: t.lr_spring?.toString() || '',
    lr_wheel_offset: t.lr_wheel_offset || '',
    lr_cw_turns: t.lr_cw_turns || '',
    rr_tire_size: t.rr_tire_size || '',
    rr_pressure: t.rr_pressure?.toString() || '',
    rr_shock: t.rr_shock || '',
    rr_spring: t.rr_spring?.toString() || '',
    rr_wheel_offset: t.rr_wheel_offset || '',
    rr_cw_turns: t.rr_cw_turns || '',
    lr_trailing_arm: t.lr_trailing_arm?.toString() || '',
    rr_trailing_arm: t.rr_trailing_arm?.toString() || '',
    third_link: t.third_link || '',
    panhard_bar: t.panhard_bar || '',
    gear_ratio: t.gear_ratio || '',
    notes: t.notes || '',
    ...libraryFieldsFromRow(t),
  });

  const handleEdit = (t: any) => {
    if (!canAccessSetupClass(t.race_class)) return;
    const loaded = loadTemplateIntoState(t);
    trackEvent('race_setup_opened', { car_class: t.race_class });
    if (isOffroadClass(t.race_class)) {
      const restored = [...customFields];
      restoreOffroadCustomFields(t.custom_fields, restored, loaded);
      onCustomFieldsChange(restored);
    } else if (t.custom_fields) {
      Object.entries(t.custom_fields).forEach(([key, value]) => {
        const existing = customFields.find(f => f.name === key);
        if (existing) loaded[`custom_${existing.id}`] = value as string;
      });
    }
    setTemplate(loaded);
    setEditingId(t.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!initialTemplate?.id) return;
    handleEdit(initialTemplate);
    // Each Saved Setups click supplies a freshly fetched row object, so clicking
    // the same record again intentionally rehydrates its persisted values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplate]);

  const handleCopySource = (id: string) => {
    setCopySourceId(id);
    if (!id) {
      setTemplate({ ...emptyTemplate(), raceClass: selectedCar || '' });
      return;
    }

    const source = templates.find(t => t.id === id);
    if (!source) return;
    const copied = loadTemplateIntoState(source);
    if (isOffroadClass(source.race_class)) {
      const restored = [...customFields];
      restoreOffroadCustomFields(source.custom_fields, restored, copied);
      onCustomFieldsChange(restored);
    } else if (source.custom_fields) {
      Object.entries(source.custom_fields).forEach(([key, value]) => {
        const existing = customFields.find(f => f.name === key);
        if (existing) copied[`custom_${existing.id}`] = value as string;
      });
    }
    copied.setup_name = '';
    setEditingId(null);
    setTemplate({ ...copied });
  };

  const openRename = (t: any) => {
    if (phase2 && testingClassReadOnly(accountAccess, t.race_class || selectedCar)) { setMessage('This base setup is read-only.'); return; }
    setRenameTarget(t);
    setRenameValue((t.setup_name || '').replace(/^\[BASE TEMPLATE\]\s*/, ''));
    setRenameError('');
  };

  const closeRename = () => {
    if (renameBusy) return;
    setRenameTarget(null);
    setRenameValue('');
    setRenameError('');
  };

  const submitRename = async () => {
    if (!user || !renameTarget) return;
    if (phase2) {
      const state = await supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: renameTarget.id });
      if (state.error || !state.data?.editable) { setRenameError('This base setup is read-only.'); return; }
    }
    const nextName = renameValue.trim();
    if (!nextName) {
      setRenameError('Please enter a base setup name.');
      return;
    }

    const storedName = String(renameTarget.setup_name || '').startsWith('[BASE TEMPLATE]')
      ? `[BASE TEMPLATE] ${nextName}`
      : nextName;

    setRenameBusy(true);
    setRenameError('');
    const { error } = await supabase
      .from('race_setups')
      .update({ setup_name: storedName })
      .eq('id', renameTarget.id)
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (error) {
      setRenameError(error.message || 'Unable to rename this base setup.');
      setRenameBusy(false);
      return;
    }

    setTemplates(prev => prev.map(t => t.id === renameTarget.id ? { ...t, setup_name: storedName } : t));
    if (editingId === renameTarget.id) {
      setTemplate(prev => ({ ...prev, setup_name: nextName }));
    }
    setMessage(`Renamed base setup to "${nextName}"`);
    setTimeout(() => setMessage(''), 3000);
    setRenameBusy(false);
    setRenameTarget(null);
    setRenameValue('');
    onTemplatesChange?.();
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    if (phase2) {
      const state = await supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: id });
      if (state.error || !state.data?.editable) { setMessage('This base setup is read-only.'); return; }
    }
    if (!confirm('Delete this base template?')) return;
    try {
      const { error } = await supabase
        .from('race_setups')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
      if (editingId === id) {
        setEditingId(null);
        setTemplate(emptyTemplate());
      }
      fetchTemplates();
      onTemplatesChange?.();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not delete this base setup.'); }
  };

  const handleNew = () => {
    if (editingId || Object.values(template).some(v => v && v !== selectedCar)) {
      if (!confirm('Start a new blank base template? Current draft will be cleared.')) return;
    }
    setEditingId(null);
    setCopySourceId('');
    setTemplate({ ...emptyTemplate(), raceClass: selectedCar || '' });
  };

  if (!user) {
    return (
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-8 text-center">
        <h2 className="text-xl font-bold text-[#1A1B23] mb-2">Create Base Setup</h2>
        <p className="text-[#6B7280] mb-4">Sign in to build reusable chassis-only base templates.</p>
        <button
          onClick={onSignInClick}
          className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-5 py-2.5 rounded-lg font-semibold transition-colors"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#1A1B23]">Create Base Setup</h2>
          <p className="text-[#6B7280] text-sm mt-1">
            Build a reusable chassis-only baseline. No track info, diagrams, or lap times — just the numbers.
          </p>
          {editingId && (
            <span className="inline-flex items-center gap-1.5 bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full text-xs font-semibold border border-amber-200 mt-2">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              Editing existing template
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleNew}
            className="bg-[#F9FAFB] hover:bg-[#F5F5F7] text-[#6B7280] hover:text-[#1A1B23] px-3 py-2 rounded-lg text-sm font-medium transition-colors border border-[#E5E7EB]"
          >
            + New Template
          </button>
        </div>
      </div>

      {/* Existing templates list */}
      {compatibleTemplates.length > 0 && (
        <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#1A1B23] mb-3">Your Base Templates ({compatibleTemplates.length})</h3>
          <ul className="space-y-2 max-h-[220px] overflow-y-auto">
            {compatibleTemplates.map(t => (
              <li key={t.id} className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 border ${editingId === t.id ? 'bg-amber-50 border-amber-200' : 'bg-[#F9FAFB] border-[#E5E7EB]'}`}>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-[#1A1B23] truncate">
                    {(t.setup_name || 'Untitled').replace(/^\[BASE TEMPLATE\]\s*/, '')}
                  </div>
                  <div className="text-xs text-[#9CA3AF]">{t.race_class || '—'}</div>
                </div>
                <button
                  onClick={() => handleEdit(t)}
                  className="text-[#00A8E8] hover:text-[#0090c7] text-xs font-semibold px-2 py-1 rounded hover:bg-[#00A8E8]/10 transition-colors"
                >
                  {phase2 && t.access?.editable !== true ? 'View' : 'Edit'}
                </button>
                <button
                  onClick={() => openRename(t)}
                  disabled={phase2 && t.access?.editable !== true}
                  className="text-[#6B7280] hover:text-[#1A1B23] text-xs font-semibold px-2 py-1 rounded hover:bg-[#E5E7EB] transition-colors"
                >
                  Rename
                </button>
                <button
                  onClick={() => handleDelete(t.id)}
                  disabled={phase2 && t.access?.editable !== true}
                  className="text-red-500 hover:text-red-700 text-xs font-semibold px-2 py-1 rounded hover:bg-red-50 transition-colors"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {phase2 && editingId && (editAccess?.id !== editingId || !editAccess.readable) ? <p role="status">Checking access to this saved base setup. Archived contents require Pro or Factory.</p> : <>
      <fieldset disabled={readOnly} className="min-w-0 space-y-6" aria-label="Base setup fields">
      {/* Template name */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-sm">
        {!editingId && compatibleTemplates.length > 0 && (
          <div className="mb-4">
            <label htmlFor={`${prefix}-copy-source`} className="block text-xs font-semibold text-[#4B5563] uppercase tracking-wider mb-1">
              Start from existing base setup
            </label>
            <select
              id={`${prefix}-copy-source`}
              value={copySourceId}
              onChange={(e) => handleCopySource(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none transition-all text-[#1A1B23] bg-[#F9FAFB] text-sm font-medium"
            >
              <option value="">Blank base setup</option>
              {compatibleTemplates.map(t => (
                <option key={t.id} value={t.id}>
                  {(t.setup_name || 'Untitled').replace(/^\[BASE TEMPLATE\]\s*/, '')} ({setupClassLabel(t.race_class) || 'No class'})
                </option>
              ))}
            </select>
            {copySourceId && (
              <p className="text-xs text-[#6B7280] mt-1.5">Setup values copied into a new draft. The original will not be changed.</p>
            )}
          </div>
        )}
        <label htmlFor={`${prefix}-name`} className="block text-xs font-semibold text-[#4B5563] uppercase tracking-wider mb-1">
          Template Name
        </label>
        <input
          id={`${prefix}-name`}
          type="text"
          value={template.setup_name}
          onChange={(e) => handleChange('setup_name', e.target.value)}
          placeholder="e.g. Late Model Dry Slick Baseline"
          className="w-full px-3 py-2.5 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none transition-all text-[#1A1B23] bg-[#F9FAFB] text-sm font-medium"
        />
        <p className="text-xs text-[#9CA3AF] mt-1.5">Class: <span className="font-medium text-[#6B7280]">{setupClassLabel(template.raceClass || selectedCar) || 'Not set'}</span></p>
      </section>

      {/* Chassis form */}
      {(template.raceClass || selectedCar) === CUSTOM_CAR ? <CustomCarSetupForm data={template} onChange={handleChange} /> : (
              <ChassisSetupForm
        data={template as any}
        customFields={customFields}
        onChange={handleChange}
        raceClass={template.raceClass || selectedCar}
        activeTab="base"
      />)}

      {(template.raceClass || selectedCar) !== CUSTOM_CAR && (<CustomFieldManager
        fields={customFields}
        onAdd={(f) => onCustomFieldsChange([...customFields, f])}
        onRemove={(id) => onCustomFieldsChange(customFields.filter(f => f.id !== id))}
        isOpen={customFieldsOpen}
        onToggle={() => setCustomFieldsOpen(!customFieldsOpen)}
      />)}

      {/* Notes */}
      {!isOffroadClass(template.raceClass || selectedCar) && <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-sm">
        <label htmlFor={`${prefix}-notes`} className="block text-xs font-semibold text-[#4B5563] uppercase tracking-wider mb-1">
          Notes
        </label>
        <textarea
          id={`${prefix}-notes`}
          value={template.notes}
          onChange={(e) => handleChange('notes', e.target.value)}
          rows={3}
          placeholder="Baseline philosophy, when to use this template, etc."
          className="w-full px-3 py-2.5 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none transition-all text-[#1A1B23] bg-[#F9FAFB] text-sm resize-y"
        />
      </section>}

      </fieldset>
      </>}
      {readOnly && <p role="status" className="rounded-lg border bg-blue-50 p-3 text-sm">Read-only base setup. All available saved values remain viewable.</p>}
      {/* Sticky save bar */}
      <div className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] bg-white border border-[#E5E7EB] rounded-xl shadow-lg p-3 flex items-center justify-between gap-3 flex-wrap">
        <div aria-live="polite" className="flex-1 min-w-0">
          {message && (
            <div className={`text-sm font-medium ${message.toLowerCase().includes('error') ? 'text-red-600' : 'text-green-700'}`}>
              {/upgrade|require.*(?:Pro|Teams)/i.test(message) ? <LockedFeatureNotice message={message} onDismiss={() => setMessage('')} /> : message}
            </div>
          )}
          {!message && (
            <span className="text-xs text-[#9CA3AF]">
              {editingId ? 'Saving will overwrite the existing template.' : 'Will save as a new base template.'}
            </span>
          )}
        </div>
        <button
          onClick={handleSave}
          disabled={saving || readOnly}
          className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-6 py-2.5 rounded-lg font-semibold transition-colors disabled:opacity-50 flex items-center gap-2 shadow-sm"
        >
          {saving ? 'Saving...' : editingId ? 'Update Template' : 'Save Template'}
        </button>
      </div>

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Rename Base Setup">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-lg font-bold text-[#1A1B23] mb-1">Rename Base Setup</h3>
            <p className="text-sm text-[#6B7280] mb-4">Only this base setup's name will change.</p>
            <label htmlFor={`${prefix}-rename`} className="block text-xs font-semibold text-[#4B5563] uppercase tracking-wider mb-1">Base setup name</label>
            <input
              id={`${prefix}-rename`}
              type="text"
              value={renameValue}
              autoFocus
              onChange={(e) => { setRenameValue(e.target.value); setRenameError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') submitRename(); if (e.key === 'Escape') closeRename(); }}
              className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-lg text-sm text-[#1A1B23] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8]"
            />
            {renameError && <div className="text-xs text-red-600 mt-2" role="alert">{renameError}</div>}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={closeRename} disabled={renameBusy} className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors disabled:opacity-50">Cancel</button>
              <button onClick={submitRename} disabled={renameBusy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#00A8E8] hover:bg-[#0090c7] text-white transition-colors disabled:opacity-50">
                {renameBusy ? 'Renaming...' : 'Rename'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CreateBaseSetupView;
