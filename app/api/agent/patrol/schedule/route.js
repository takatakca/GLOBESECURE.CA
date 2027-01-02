import {NextResponse} from "next/server";
import {getSession} from "../../../../../lib/auth";
import {database} from "../../../../../lib/db";
import {patrolPageParams} from "../../../../../lib/agent-patrol.mjs";
import {agentPatrolPage} from "../../../../../lib/agent-patrol-page.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request){
  const session=await getSession();
  if(!session?.roles?.includes("globesecure_agent"))return NextResponse.json({error:"Accès agent refusé."},{status:403});
  const params=patrolPageParams(new URL(request.url).searchParams);
  if(!params)return NextResponse.json({error:"Page de rondes invalide."},{status:400});
  const pool=database();
  if(!pool)return NextResponse.json({error:"Base de données non configurée."},{status:503});
  try{
    const page=await agentPatrolPage(pool,session,params);
    if(!page)return NextResponse.json({error:"Page de rondes indisponible."},{status:404});
    if(page.overflow)return NextResponse.json({error:"Trop de rondes pour une seule page."},{status:422});
    return NextResponse.json(page,{headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({error:"Programme de ronde indisponible."},{status:503});}
}
