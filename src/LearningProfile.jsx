import React, {useEffect, useMemo, useState} from 'react';
import {BookOpen, GraduationCap, Save, Sparkles} from 'lucide-react';
import {countries, studyFields, studyLevels} from '../shared/curriculum.js';
import {recognizedTogoInstitutions, togoAcademicCatalog, getTogoFaculties} from '../shared/togo-academic-catalog.js';
import {api} from './lib/api.js';

const initial={country:'TG',institution:'Université de Lomé',field:'gestion-marketing',level:'licence-1',role:'student',faculty:'',program:''};
const togoInstitutionOptions=[...new Set([...recognizedTogoInstitutions,'Autre établissement'])];

export default function LearningProfile({profile,onSaved}){
 const [form,setForm]=useState({...initial,...(profile||{})});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 useEffect(()=>{setForm({...initial,...(profile||{})})},[profile]);

 const country=countries.find(x=>x.id===form.country)||countries[0];
 const institutionOptions=form.country==='TG'?togoInstitutionOptions:country.institutions;
 const faculties=useMemo(()=>form.country==='TG'?getTogoFaculties(form.institution):[],[form.country,form.institution]);
 const selectedFaculty=faculties.find(x=>x.id===form.faculty)||null;
 const programs=selectedFaculty?.programs||[];
 const selectedProgram=programs.find(x=>x.id===form.program)||null;
 const field=studyFields.find(x=>x.id===form.field)||studyFields[0];
 const hasDetailedCatalog=faculties.length>0;
 const useCustomInstitution=form.institution==='Autre établissement'||form.institution==='Autre établissement reconnu (à préciser)';

 function changeCountry(id){
  const next=countries.find(x=>x.id===id)||countries[0];
  const institution=id==='TG'?'Université de Lomé':next.institutions[0];
  setForm(f=>({...f,country:id,institution,customInstitution:'',faculty:'',program:''}));
  setSuccess('');
 }
 function changeInstitution(value){
  setForm(f=>({...f,institution:value,customInstitution:'',faculty:'',program:''}));
  setSuccess('');
 }
 function changeFaculty(id){
  const faculty=faculties.find(x=>x.id===id);
  setForm(f=>({...f,faculty:id,program:'',field:faculty?.fieldId||f.field,facultyName:faculty?.name||''}));
  setSuccess('');
 }
 function changeProgram(id){
  const program=programs.find(x=>x.id===id);
  setForm(f=>({...f,program:id,field:program?.fieldId||selectedFaculty?.fieldId||f.field,programName:program?.name||'',programGrade:program?.grade||''}));
  setSuccess('');
 }
 async function save(e){
  e.preventDefault();setBusy(true);setError('');setSuccess('');
  try{
   const programUnits=selectedProgram?Object.entries(selectedProgram.unitsBySemester||{}).flatMap(([semester,units])=>units.map(unit=>({semester,...unit}))).slice(0,60):[];
   const payload={
    ...form,
    faculty:selectedFaculty?.id||'',
    facultyName:selectedFaculty?.name||'',
    program:selectedProgram?.id||'',
    programName:selectedProgram?.name||'',
    programGrade:selectedProgram?.grade||'',
    programCurriculumStatus:selectedProgram?.curriculumStatus||'not_in_catalog',
    programSourceUrl:selectedProgram?.sourceUrl||togoAcademicCatalog[form.institution]?.sourceUrl||'',
    programUnits
   };
   const data=await api('/api/learning/profile','PATCH',payload);
   onSaved?.(data);
   setSuccess('Votre parcours pédagogique est enregistré. Mentora peut maintenant tenir compte de votre établissement, de votre composante et de votre filière.');
  }catch(e){setError(e.message||'Impossible d’enregistrer ce parcours.')}finally{setBusy(false)}
 }
 const semesters=selectedProgram?.unitsBySemester||{};
 const hasOfficialUnits=Object.keys(semesters).length>0;

 return <section className="learn-panel academic-profile">
  <div className="panel-heading"><GraduationCap size={21}/><div><h3>Mon parcours d’études</h3><p>Choisissez votre établissement et, lorsqu’il est documenté, votre parcours universitaire exact.</p></div></div>
  <form onSubmit={save}>
   <div className="profile-grid">
    <label>Votre profil<input value={form.role==='teacher'?'Enseignant':form.role==='admin'?'Administrateur':'Étudiant'} readOnly disabled/></label>
    <label>Pays<select value={form.country} onChange={e=>changeCountry(e.target.value)}>{countries.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
    <label>Université / établissement<select value={form.institution} onChange={e=>changeInstitution(e.target.value)}>{institutionOptions.map(x=><option key={x}>{x}</option>)}</select></label>
    {useCustomInstitution&&<label>Nom de l’établissement<input maxLength={160} value={form.customInstitution||''} onChange={e=>setForm(f=>({...f,customInstitution:e.target.value}))} placeholder="Saisissez le nom de votre établissement"/></label>}
    {hasDetailedCatalog?<>
     <label>Faculté, école ou institut<select value={form.faculty||''} onChange={e=>changeFaculty(e.target.value)}><option value="">Choisir une composante</option>{faculties.map(x=><option key={x.id} value={x.id}>{x.code} — {x.name}</option>)}</select></label>
     <label>Filière / parcours<select value={form.program||''} onChange={e=>changeProgram(e.target.value)} disabled={!selectedFaculty}><option value="">Choisir une filière ou un parcours</option>{programs.map(x=><option key={x.id} value={x.id}>{x.name} · {x.grade}</option>)}</select></label>
    </>:<label>Filière / domaine<select value={form.field} onChange={e=>setForm(f=>({...f,field:e.target.value}))}>{studyFields.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
    <label>Niveau d’études<select value={form.level} onChange={e=>setForm(f=>({...f,level:e.target.value}))}>{studyLevels.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
   </div>

   {selectedFaculty?.components?.length>0&&<div className="profile-subjects"><span><BookOpen size={15}/> Départements et composantes de la structure</span><div>{selectedFaculty.components.map(x=><small key={x}>{x}</small>)}</div></div>}

   {selectedProgram&&<div className="profile-subjects">
    <span><BookOpen size={15}/> {hasOfficialUnits?'Unités d’enseignement relevées sur la fiche officielle':'Programme référencé par l’établissement'}</span>
    {hasOfficialUnits?Object.entries(semesters).map(([semester,units])=><details key={semester} className="curriculum-semester"><summary>{semester} · {units.reduce((sum,x)=>sum+Number(x.credits||0),0)} crédits listés</summary><ul>{units.map(x=><li key={x.code}><b>{x.code}</b> — {x.title} ({x.credits} crédits, {x.nature.toLowerCase()})</li>)}</ul></details>):
     <p>Le catalogue institutionnel confirme ce parcours, mais la fiche publique consultée ne donne pas le détail des unités d’enseignement par semestre. Mentoratplus ne présente donc pas de liste de matières comme officiellement validée pour cette filière.</p>}
    <p><a href={selectedProgram.sourceUrl||togoAcademicCatalog[form.institution]?.sourceUrl} target="_blank" rel="noreferrer">Consulter la source académique officielle</a></p>
   </div>}

   {form.country==='TG'&&!hasDetailedCatalog&&<div className="profile-subjects"><span><BookOpen size={15}/> Catalogue institutionnel à compléter</span><p>Cette structure figure dans la liste ministérielle consultée, mais Mentoratplus ne dispose pas encore d'une maquette publique vérifiée pour ses filières et unités d'enseignement. Les matières ci-dessous sont des repères généraux, pas un programme officiel de cet établissement.</p></div>}
   {!hasOfficialUnits&&<div className="profile-subjects"><span><BookOpen size={15}/> Matières indicatives du domaine</span><div>{field.subjects.map(subject=><small key={subject}>{subject}</small>)}</div><p>Ces matières donnent un aperçu général. Elles ne remplacent pas la maquette pédagogique officielle de votre parcours et doivent être recoupées avec votre établissement.</p></div>}

   {error&&<p className="form-error" role="alert">{error}</p>}{success&&<p className="learn-success" role="status">{success}</p>}
   <button className="primary" disabled={busy||(useCustomInstitution&&!form.customInstitution?.trim())}><Save size={16}/>{busy?'Enregistrement…':'Enregistrer mon parcours'} <Sparkles size={15}/></button>
  </form>
 </section>;
}
