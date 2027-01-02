import {NextResponse} from "next/server";
import {getSession} from "../../../../../lib/auth";
import {database} from "../../../../../lib/db";
import {historyParams} from "../../../../../lib/assignment-history.mjs";
import {assignmentHistoryPage} from "../../../../../lib/assignment-history-page.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_supervisor"))return NextResponse.json({error:"Accès supervision refusé."},{status:403});
  const params=historyParams(new URL(request.url).searchParams);
  if(!params)return NextResponse.json({error:"Identifiant, page ou révision invalide."},{status:400});
  const pool=database();
  if(!pool)return NextResponse.json({error:"Base non configurée."},{status:503});
  try{
    const result=await assignmentHistoryPage(pool,session.tenant,params);
    if(!result)return NextResponse.json({error:"Affectation introuvable."},{status:404});
    if(result.stale)return NextResponse.json({error:"Historique modifié. Relisez les changements les plus récents."},{status:409});
    if(params.legacy&&result.has_more)return NextResponse.json({error:"Utilisez la consultation par pages pour cet historique."},{status:422});
    return NextResponse.json(params.legacy?{events:result.events}:result,{headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({error:"Historique indisponible."},{status:503});}
}
