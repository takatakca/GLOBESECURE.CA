"use client";
import {useId} from "react";
import {formatMontrealTime,montrealInstants} from "../../lib/montreal-clock.mjs";

export default function MontrealMinuteField({name,label,disabled,minute,occurrence,onChange}){
  const hint=useId();
  const instants=montrealInstants(minute);
  const gap=minute!==""&&!instants.length;
  const message="Cette heure n’existe pas à Montréal. Choisissez une autre heure.";
  return <div>
    <label>{label} à Montréal *
      <input type="datetime-local" name={name} required disabled={disabled}
        aria-describedby={hint} aria-invalid={gap} value={minute}
        onChange={event=>{
          const input=event.currentTarget;
          input.setCustomValidity(input.value&&!montrealInstants(input.value).length?message:"");
          onChange(input.value);
        }}/>
    </label>
    <p id={hint} role="status" className={gap?"form-error":"muted"}>
      {gap?message:instants.length===2?"Cette heure se présente deux fois à Montréal."
        :instants.length===1?formatMontrealTime(instants[0]):"Utilisez l’heure de Montréal, même en déplacement."}
    </p>
    {instants.length===2&&<label>{label} · occurrence *
      <select key={minute} name={name+"Occurrence"} required disabled={disabled}
        value={occurrence} onChange={event=>onChange(minute,event.currentTarget.value)} aria-describedby={hint}>
        <option value="">Choisir l’heure exacte</option>
        {instants.map((instant,index)=><option value={instant} key={instant}>
          {index===0?"Première":"Deuxième"} · {formatMontrealTime(instant)}
        </option>)}
      </select>
    </label>}
  </div>;
}
