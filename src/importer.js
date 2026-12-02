/* ================= importer: read a P&L file (PDF / Excel / CSV), sort every account into the standard categories, check the totals ================= */
var IMP_SECS={"營業收入":1,"營業成本":1,"營業費用":1};
var IMP_PLATS=[[/uber/i,"UBER"],[/熊貓|foodpanda|panda/i,"熊貓"],[/gomaji|夠麻吉/i,"夠麻吉"],[/lalamove|啦啦/i,"Lalamove"]];
var IMP_COSTCATS=["食材成本","包材耗材","人事費用","租金","水電燃料","金流手續費","行銷費用","修繕與清潔","一般營運費用","折舊攤提","營業稅","內部交易"];
/* keyword dictionary for expense accounts. Every keyword found in the account name is a vote; the longest keyword wins,
   so "保險費-健保費" goes to 人事費用 (健保費) and "台新設備管理費" to 一般營運費用 (設備管理費) instead of 租金 (管理費).
   A tie between two categories, a weak keyword, or no keyword at all means the account is put in the closest category and marked for checking. */
var IMP_DICT={
  "營業稅":["營業稅","營業税","營業稅額"],
  "包材耗材":["免洗","餐具","包材","包裝","耗材","紙盒","紙袋","塑膠袋","吸管","外帶盒","便當盒","紙杯","杯蓋","打包","非食材","手套","保鮮膜","鋁箔"],
  "人事費用":["薪","薪資","薪工","薪水","津貼","勞健保","勞保","健保","勞保費","健保費","勞退","勞退費","退休金","員工福利","福利金","福利","加班","獎金","紅利","分紅","伙食","伙食費","誤餐","工讀","鐘點","計時","二代健保","職工","團保","年終","三節","員工","人事","勞務報酬","兼職"],
  "租金":["租金","房租","店租","租賃","管理費","大樓管理費","停車位"],
  "水電燃料":["水費","電費","水電","瓦斯","燃料","天然氣","燃氣","桶裝瓦斯","自來水","台電"],
  "金流手續費":["手續費","刷卡","金流","linepay","line pay","街口","悠遊付","全支付","全盈","錢包","收單","電子支付","行動支付","信用卡"],
  "行銷費用":["廣告","行銷","宣傳","促銷","會員","網紅","ocard","印刷","設計費","文宣","dm","傳單","菜單","包膜","招牌","活動","公關","贈品","集點","試吃","品牌","業配","社群","廣告費","廣告機"],
  "修繕與清潔":["修繕","維修","維護","消毒","清潔","洗滌","除蟲","保養","清運","垃圾","廚餘","環保","資源回收","廁所","衛生紙","洗碗","清潔劑","抽油煙","油煙","水塔","化糞","病媒","洗地","濾芯","濾網","濾紙","清洗"],
  "一般營運費用":["文具","電腦","通訊","電話","網路","郵電","郵電費","郵資","會計","記帳","勞務費","保險","火險","責任險","意外險","保全","公播","音樂","拜拜","供品","運費","規費","雜","雜項","其他","交際","書報","訓練","旅費","差旅","車資","交通","交通費","停車費","捐贈","軟體","系統","顧問","律師","罰款","罰單","違規","佣金","影印","工本費","發票","inline","訂位","設備管理費","設備","五金","徵才","徵才廣告","求才","人力銀行","104","匯費","匯款","銀行","年費","月費","訂閱","租車","油資"]
};
/* priority keywords: decide the category before anything else */
var IMP_FIRST=[[/營業稅|營業税/,"營業稅","營業稅"],[/(開辦|期初).*(物料|冰品|醬料|湯底|食材|肉品|飲料).*攤/,"折舊攤提","開辦時買的食材物料分期攤提：要算食材成本還是攤提請確認",1],[/折舊|攤提|攤銷|耗竭|開辦費/,"折舊攤提","折舊或攤提"]];
/* keywords that only suggest a category: the account is still marked for checking */
var IMP_WEAK=[[/乾冰/,"包材耗材","乾冰通常是上桌或保冷耗材"],[/總部|預備金|分攤|權利金|上繳/,"一般營運費用","付給總部的款項，看不出實際用途"],[/保證金|押金|暫付|代付|預付/,"一般營運費用","像是暫時性的款項，不一定是當月費用"],[/餐費|點心|飲料/,"人事費用","可能是員工伙食，也可能是招待"]];
var IMP_PAY=/現金|信用卡|刷卡|linepay|line pay|街口|全支付|悠遊|電子支付|行動支付|禮券|票券|轉帳|匯款/i;
var IMP_REASONS={mismatch_R:"營業收入加總和原表的總計對不上",mismatch_C:"營業成本加總和原表對不上",mismatch_O:"營業費用加總和原表對不上",mismatch_N:"淨利和原表對不上",
  no_totals:"檔案裡沒有總計可以核對",unknown_accounts:"有系統沒看過的科目，需要確認分類",month_exists:"這個月份已經有資料，要確認是否取代",
  name_mismatch:"檔案上的公司名稱和這家店不一樣",new_store:"這是新的分店名稱"};
/* account name without the bookkeeper's notes, so the same account matches every month: "燃料費(9月瓦斯5040)" -> "燃料費" */
function impName(t){
  var s=String(t||"").replace(/[\s\u3000]+/g," ").trim(),x;
  while((x=s.replace(/\s*[(（][^()（）]*[)）]\s*$/,""))!==s&&x)s=x;
  return s;
}

function impIsPct(t){return typeof t==="string"&&/%/.test(t)}
function impNum(t){
  if(typeof t==="number")return isFinite(t)?t:null;
  var s=String(t==null?"":t).trim();if(!s||/%$/.test(s))return null;
  var neg=/^\(.*\)$/.test(s)||/^[-−－]/.test(s);s=s.replace(/^\(|\)$/g,"").replace(/^[-−－]/,"").replace(/[,，\s]/g,"");
  if(!/^\d+(\.\d+)?$/.test(s))return null;var v=parseFloat(s);return neg?-v:v;
}
function impPlat(n){for(var i=0;i<IMP_PLATS.length;i++)if(IMP_PLATS[i][0].test(n))return IMP_PLATS[i][1];return ""}
function impYM(y,m){y=+y;m=+m;if(y<200)y+=1911;if(y<2000||y>2100||m<1||m>12)return "";return y+"-"+(m<10?"0":"")+m}
/* month from text such as 2026/06/01至2026/06/30, 115年6月, 115-06, 2026-07 */
function impPeriod(t){
  t=String(t||"");var m,a,b;
  m=/(\d{3,4})[\/.\-年](\d{1,2})[\/.\-月](\d{1,2})日?\s*(?:至|~|～|-|－|到)\s*(\d{3,4})[\/.\-年](\d{1,2})[\/.\-月](\d{1,2})/.exec(t);
  if(m){a=impYM(m[1],m[2]);b=impYM(m[4],m[5]);return a&&a===b?a:(a&&b?"RANGE:"+a+"~"+b:"")}
  m=/(\d{3,4})\s*年\s*(\d{1,2})\s*月/.exec(t);if(m)return impYM(m[1],m[2]);
  m=/(?:^|[^\d])(\d{4}|1[01]\d)[\/\-.](\d{1,2})(?![\d\/\-.]*\d{2}[\/\-.]\d)/.exec(t);if(m)return impYM(m[1],m[2]);
  return "";
}
function impSecOf(label){
  if(/營業外/.test(label))return "skip";
  if(/收入|營收/.test(label))return "營業收入";
  if(/成本|進貨|進料/.test(label))return "營業成本";
  if(/費用|支出/.test(label))return "營業費用";
  return null;
}

/* lines: array of arrays of cells (strings or numbers). Returns everything the upload page needs. */
function impParse(lines,fileName,sheetName){
  var out={items:[],stated:{},period:"",company:"",nonop:[],notes:[],sheet:sheetName||""},sec=null,autoSec="",T={},head=[],amtCol=-1,ended=false,tail=0,per={};
  var hasSec=function(x){return out.items.some(function(i){return i.s===x})};
  lines.forEach(function(raw,li){
    raw=raw||[];
    var cells=raw.filter(function(c){return c!==null&&c!==undefined&&String(c).trim()!==""&&!impIsPct(c)});
    if(!cells.length)return;
    /* everything under the final line (本期損益) is the bookkeeper's notes, e.g. a list of utility bills */
    if(ended){var tl=cells.filter(function(c){return impNum(c)===null}).join("");
      if(/所得稅|本期淨利|本期損益|本期淨損|稅後/.test(tl)){var tv=cells.map(impNum).filter(function(v){return v!==null})[0];if(/所得稅/.test(tl)&&!/總計|合計/.test(tl)&&tv)out.tax=tv;return}
      if(cells.some(function(c){return impNum(c)!==null}))tail++;return}
    /* header row such as 主科目名稱｜金額｜小計｜總計｜百分比: remember which column holds each account's own amount */
    if(amtCol<0&&!out.items.length){for(var ci=0;ci<raw.length;ci++)if(/^(本期)?金額$/.test(String(raw[ci]==null?"":raw[ci]).replace(/\s/g,""))){amtCol=ci;break}}
    var nums=[],labs=[];
    cells.forEach(function(c){var v=impNum(c);if(v===null)labs.push(String(c).trim());else nums.push(v)});
    var text=labs.join(" ");
    if(/^公司(名稱)?$/.test(labs[0]||"")&&labs[1])out.company=labs.slice(1).join("");
    if(li<25&&sec===null&&!nums.length)head.push(text);
    if(li<25||/區間|期間|年月|月份/.test(text)){var pd=impPeriod(text.replace(/(列印|製表|印表)(日期)?[：:]?\s*[\d\/\-.]+/g,""));
      if(pd){var kind=/區間|期間|至|~|～/.test(text)?"range":"title";if(!per[kind])per[kind]=pd}}
    if(!labs.length)return;
    var first=labs[0];
    if(IMP_SECS[first]&&labs.length>1&&nums.length){sec=first;if(autoSec===first)autoSec="";labs=labs.slice(1);text=labs.join(" ");first=labs[0]}
    var label=text.replace(/^[*＊\s]+/,"").replace(/[：:]\s*$/,"").trim();
    var isTot=/^[*＊]/.test(text)||/合計|總計|小計|毛利|淨利|淨損|本期損益|稅前/.test(label)||/^營業(利益|損失|損益|虧損)/.test(label)||/[：:]/.test(text);
    if(isTot){
      if(!nums.length){var s0=impSecOf(label);if(s0){sec=s0;if(autoSec===s0)autoSec=""}return}
      var v=nums[0];
      if(/本期損益|稅前|稅後/.test(label)){T.NN=v;ended=true}
      else if(/營業淨利|營業淨損|營業損益|^營業(利益|損失|虧損)/.test(label))T.N=v;
      else if(/毛利/.test(label)){T.GP=v;if(sec==="營業成本"||sec==="營業收入"){sec="營業費用";autoSec="營業費用"}}
      else if(/營業外/.test(label)){}
      else if(/(銷貨|營業)?收入/.test(label)&&!/成本|費用/.test(label)){T.R=v;if(sec==="營業收入"&&hasSec("營業收入")){sec="營業成本";autoSec="營業成本"}}
      else if(/成本/.test(label)){T.C=v;if(sec==="營業成本"&&hasSec("營業成本")){sec="營業費用";autoSec="營業費用"}}
      else if(/費用/.test(label)){T.O=v;if(sec==="營業費用"&&hasSec("營業費用"))sec=null}
      if(/毛利/.test(label)&&sec==="營業成本"){sec="營業費用";autoSec="營業費用"}
      return;
    }
    if(!nums.length){var s1=impSecOf(label);if(s1&&label.length<=12){sec=s1;if(autoSec===s1)autoSec=""}return}
    if(!sec)return;
    if(/^(期間|月份|年月|公司名稱|大類|科目|金額)/.test(label))return;
    var amt=nums[0];if(amtCol>=0&&raw.length>amtCol&&impNum(raw[amtCol])!==null)amt=impNum(raw[amtCol]);if(!amt)return;
    label=impName(label)||label;
    if(sec==="skip"){out.nonop.push({n:label,a:amt});return}
    var s2=sec;if(s2==="營業收入"&&/成本|進貨|進料/.test(label)&&!/收入/.test(label))s2="營業成本";
    out.items.push({s:s2,n:label.slice(0,80),a:Math.round(amt*100)/100,auto:s2!==sec||(autoSec&&sec===autoSec)?1:0});
  });
  /* company name: first heading line that is not a title */
  for(var i=0;i<head.length&&!out.company;i++){var x=head[i].replace(/\s+/g,"");if(x&&!/損益|頁|日期|區間|期間|部門|科目|QRLabel|^[\d\/\-.]+$|公司名稱|收入|成本|費用|大類|金額|說明/.test(x)&&x.length<=40&&/[一-鿿]/.test(x)){out.company=x;break}}
  /* month: the date range printed on the statement wins, then the title, then the sheet name, then the file name */
  if(sheetName){var sp=impPeriod(String(sheetName));if(/^\d{4}-\d{2}$/.test(sp))per.sheet=sp}
  if(fileName){var f=String(fileName).replace(/\.[^.]+$/,"");var m=/(\d{3,4})[\-_.年](\d{1,2})/.exec(f);if(m)per.file=impYM(m[1],m[2])}
  out.period=per.range||per.title||per.sheet||per.file||"";
  var seen={};["range","title","sheet"].forEach(function(k){if(/^\d{4}-\d{2}$/.test(per[k]||""))seen[per[k]]=1});
  if(Object.keys(seen).length>1)out.notes.push("檔案上的月份寫法不一致（"+Object.keys(seen).join("、")+"），系統用日期區間的 "+out.period+"，請確認。");
  if(tail)out.notes.push("表格最下面有 "+tail+" 列附註（例如帳單明細），沒有列入計算。");
  /* some bookkeeping software prints costs and expenses as negative numbers: turn them positive so 收入−成本−費用 works */
  var flipped=[];[["營業成本","C"],["營業費用","O"],["營業收入","R"]].forEach(function(x){
    var its=out.items.filter(function(i){return i.s===x[0]});if(!its.length)return;
    var sum=its.reduce(function(a,i){return a+i.a},0),neg=its.filter(function(i){return i.a<0}).length;
    if((T[x[1]]!=null&&T[x[1]]<0&&sum<0)||(T[x[1]]==null&&sum<0&&neg*2>its.length)){its.forEach(function(i){i.a=-i.a});if(T[x[1]]!=null)T[x[1]]=-T[x[1]];flipped.push(x[0])}});
  if(flipped.length){out.flipped=flipped;out.notes.push("這份報表把"+flipped.join("、")+"記成負數，系統已自動轉成正數計算（金額不變）。");
    if(T.GP!=null&&T.GP<0&&T.R!=null&&T.R>0&&T.C!=null&&Math.abs(T.R-T.C+T.GP)<1)T.GP=-T.GP}
  if(out.items.some(function(i){return i.auto}))out.notes.push("原表沒有「"+out.items.filter(function(i){return i.auto}).map(function(i){return i.s}).filter(function(v,i,a){return a.indexOf(v)===i}).join("、")+"」的標題，系統依合計列的位置判斷大類，請看一下明細。");
  if(out.tax)out.notes.push("所得稅 "+Math.round(Math.abs(out.tax)).toLocaleString()+" 元不列入營業損益（儀表板看的是稅前的營業淨利）。");
  if(T.R!=null)out.stated.R=T.R;
  if(T.C!=null)out.stated.C=T.C;else if(T.R!=null&&T.GP!=null)out.stated.C=T.R-T.GP;
  if(T.N!=null)out.stated.N=T.N;else if(T.NN!=null&&!out.nonop.length)out.stated.N=T.NN;
  if(T.O!=null)out.stated.O=T.O;else if(T.GP!=null&&out.stated.N!=null)out.stated.O=T.GP-out.stated.N;
  if(out.nonop.length)out.notes.push("營業外收支（"+out.nonop.map(function(x){return x.n}).join("、")+"）不列入營業損益。");
  return out;
}

/* pick a standard category for one account. maps: {own:{name:{s,c}}, any:{name:{s,c}}}
   returns {c: category, k: learned | rule | guess, why: plain-language reason}. "guess" means: shown in yellow, someone should look at it. */
function impVote(n){
  var low=n.toLowerCase(),best={},cats=Object.keys(IMP_DICT);
  cats.forEach(function(c){IMP_DICT[c].forEach(function(w){if(low.indexOf(w)>=0&&(!best[c]||w.length>best[c].length))best[c]=w})});
  var r=Object.keys(best).map(function(c){return {c:c,w:best[c]}}).sort(function(a,b){return b.w.length-a.w.length||cats.indexOf(a.c)-cats.indexOf(b.c)});
  return r;
}
function impClassify(it,maps){
  var n=it.n,o=maps.own[n]||null,a=maps.any[n]||null;
  if(o&&o.s===it.s)return {c:o.c,k:"learned",why:"沿用這家店之前的分類"};
  var pl=impPlat(n),R;
  if(it.s==="營業收入"){
    if(pl)R={c:pl+"外送",k:"rule",why:"外送平台營業額"};
    else{var g=/^(.+?)[-－]\s*營業額/.exec(n);
      if(g)R={c:g[1]+"外送",k:"rule",why:"「"+g[1]+"」的營業額"};
      else if(/利息|補助|加盟|權利金|租金收入|其他|雜項|獎勵|退稅|贊助|佣金收入/.test(n))R={c:"其他收入",k:"rule",why:"非本業收入"};
      else if(/銷貨|營業|門市|內用|外帶|餐飲|收入|營收/.test(n))R={c:"內用/外帶",k:"rule",why:IMP_PAY.test(n)?"依付款方式分列的門市收入":"門市收入"};
      else R={c:"內用/外帶",k:"guess",why:"看不出是哪個通路"};}
  }else if(it.s==="營業成本"){
    if(/免洗|餐具|包材|包裝|耗材|非食材/.test(n))R={c:"包材耗材",k:"rule",why:"非食材的耗材"};
    else if(/薪|租金|水電|瓦斯|手續費|廣告|折舊/.test(n))R={c:"食材成本",k:"guess",why:"放在營業成本，但名稱像費用"};
    else R={c:"食材成本",k:"rule",why:"進貨成本"};
  }else{
    if(pl&&!/營業額/.test(n))R={c:pl+"平台費用",k:"rule",why:"外送平台的費用"};
    else{var g2=/^(.+?)[-－]\s*(服務費|廣告費|促銷|上架費|退款|抽成)/.exec(n);
      if(g2&&!IMP_PAY.test(g2[1]))R={c:g2[1]+"平台費用",k:"rule",why:"「"+g2[1]+"」平台的費用"};}
    if(!R)for(var i=0;i<IMP_FIRST.length;i++)if(IMP_FIRST[i][0].test(n)){R={c:IMP_FIRST[i][1],k:IMP_FIRST[i][3]?"guess":"rule",why:IMP_FIRST[i][2]};break}
    if(!R)for(var j=0;j<IMP_WEAK.length;j++)if(IMP_WEAK[j][0].test(n)){
      var v0=impVote(n.replace(IMP_WEAK[j][0],""));R={c:v0.length?v0[0].c:IMP_WEAK[j][1],k:v0.length&&!/保證金|押金|暫付|代付|預付|預備金/.test(n)?"rule":"guess",why:IMP_WEAK[j][2]};
      if(v0.length&&R.k==="rule")R.why="關鍵字「"+v0[0].w+"」";break}
    if(!R){var v=impVote(n);
      if(!v.length)R={c:"一般營運費用",k:"guess",why:"沒有認得的關鍵字"};
      else if(v.length>1&&v[1].w.length===v[0].w.length&&v[1].c!==v[0].c)R={c:v[0].c,k:"guess",why:"「"+v[0].w+"」和「"+v[1].w+"」指向不同分類"};
      else R={c:v[0].c,k:"rule",why:"關鍵字「"+v[0].w+"」"};}
  }
  /* another client's learned category only helps when the rules are unsure */
  if(a&&a.s===it.s&&a.c===R.c&&R.k==="guess")return {c:a.c,k:"rule",why:"其他客戶也這樣分"};
  if(a&&a.s===it.s&&R.k==="guess")return {c:a.c,k:"guess",why:"其他客戶把同名科目歸在「"+a.c+"」，請確認"};
  return R;
}
function impSums(items){var t={R:0,C:0,O:0};items.forEach(function(i){t[i.s==="營業收入"?"R":i.s==="營業成本"?"C":"O"]+=i.a});t.N=t.R-t.C-t.O;["R","C","O","N"].forEach(function(k){t[k]=Math.round(t[k]*100)/100});return t}
function impCheck(stated,sums){var r=[];["R","C","O","N"].forEach(function(k){if(stated[k]!=null&&Math.abs(stated[k]-sums[k])>0.5)r.push("mismatch_"+k)});if(!Object.keys(stated).length)r.push("no_totals");return r}

/* ---------- file readers ---------- */
async function impReadPdf(buf){
  var lib=window.pdfjsLib;if(!lib)throw new Error("PDF 讀取元件沒有載入成功，請重新整理頁面再試一次。");
  if(lib.GlobalWorkerOptions&&!lib.GlobalWorkerOptions.workerSrc)lib.GlobalWorkerOptions.workerSrc=PDF_WORKER;
  var doc=await lib.getDocument({data:buf}).promise,lines=[];
  for(var p=1;p<=doc.numPages;p++){
    var page=await doc.getPage(p),tc=await page.getTextContent(),rows=[];
    tc.items.forEach(function(it){if(!it.str||!it.str.trim())return;var y=it.transform[5],x=it.transform[4];
      var r=null;for(var i=0;i<rows.length;i++)if(Math.abs(rows[i].y-y)<=2.5){r=rows[i];break}
      if(!r){r={y:y,items:[]};rows.push(r)}r.items.push({x:x,w:it.width||0,s:it.str})});
    rows.sort(function(a,b){return b.y-a.y});
    rows.forEach(function(r){r.items.sort(function(a,b){return a.x-b.x});
      var cells=[],cur="",lastEnd=null;
      r.items.forEach(function(it){var gap=lastEnd==null?0:it.x-lastEnd;if(cur&&gap>3){cells.push(cur);cur=""}cur+=it.s;lastEnd=it.x+it.w});
      if(cur)cells.push(cur);
      var flat=[];cells.forEach(function(c){c.trim().split(/\s{2,}|\t/).forEach(function(part){
        /* split a trailing number off its label: "銷貨收入 407281.000" */
        var toks=part.trim().split(/\s+/),lab=[];toks.forEach(function(t){if(impNum(t)!==null){if(lab.length){flat.push(lab.join(" "));lab=[]}flat.push(t)}else lab.push(t)});if(lab.length)flat.push(lab.join(" "))})});
      lines.push(flat)});
  }
  return lines;
}
/* every visible sheet: one workbook often holds several months, one sheet each */
function impReadSheets(buf,isCsv){
  var X=window.XLSX;if(!X)throw new Error("Excel 讀取元件沒有載入成功，請重新整理頁面再試一次。");
  var wb=isCsv?X.read(new TextDecoder("utf-8").decode(buf),{type:"string"}):X.read(buf,{type:"array"});
  var meta=(wb.Workbook&&wb.Workbook.Sheets)||[];
  return wb.SheetNames.filter(function(n,i){return !(meta[i]&&meta[i].Hidden)}).map(function(n){
    return {name:n,lines:X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:""}).map(function(r){return r.map(function(c){return typeof c==="string"?c.trim():c})})}});
}
/* returns one parsed statement per month found in the file (sheets without accounts are skipped) */
async function impReadFile(file){
  var name=file.name||"",ext=(name.split(".").pop()||"").toLowerCase(),buf=await file.arrayBuffer();
  var parts;
  if(ext==="pdf")parts=[{name:"",lines:await impReadPdf(new Uint8Array(buf))}];
  else if(ext==="xlsx"||ext==="xls"||ext==="csv")parts=impReadSheets(buf,ext==="csv");
  else throw new Error("只支援 PDF、Excel（.xlsx／.xls）與 CSV 檔。");
  var out=parts.map(function(p){return impParse(p.lines,name,parts.length>1?p.name:"")}).filter(function(r){return r.items.length});
  if(!out.length)throw new Error(ext==="pdf"?"這份 PDF 讀不到任何科目與金額。如果是掃描或拍照的檔案，目前還讀不了，請改傳會計軟體直接匯出的 PDF 或 Excel。":"這個檔案讀不到任何科目與金額。請確認格式，或下載範本照著填。");
  return out;
}
function impTemplate(){
  var X=window.XLSX;if(!X)return;
  var A=[["期間","2026-07","← 請改成這份損益表的年月"],["公司名稱",""],[],["大類","科目","金額"],
    ["營業收入","銷貨收入",0],["營業收入","UBER-營業額",0],["營業收入","熊貓-營業額",0],
    ["營業成本","食材進貨",0],
    ["營業費用","薪資",0],["營業費用","勞健保費",0],["營業費用","租金支出",0],["營業費用","水電費",0],["營業費用","瓦斯費",0],
    ["營業費用","免洗餐具",0],["營業費用","UBER-服務費",0],["營業費用","熊貓-服務費",0],["營業費用","信用卡手續費",0],
    ["營業費用","廣告費",0],["營業費用","修繕費",0],["營業費用","清潔用品",0],["營業費用","營業稅",0],["營業費用","其他費用",0],
    [],["營業收入合計",""],["營業成本合計",""],["營業費用合計",""],["營業淨利",""],
    [],["說明：一個檔案放一個月份。科目名稱照會計帳上的寫法填就好，系統會自動分類；可以自己增減列。最下面的合計若有填，系統會拿來核對。"]];
  var ws=X.utils.aoa_to_sheet(A);ws["!cols"]=[{wch:14},{wch:22},{wch:14}];
  var wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,"損益表");X.writeFile(wb,"損益表上傳範本.xlsx");
}
