import {
    exportCustomizedAnalytics
} from './e2ec.js'

const ids = ['aiesec_token', 'lc_name','product_name', 'exchange_status', 'start_date', 'end_date'];
let [aiesec_token, lc_name, product_name, exchange_status, start_date, end_date] = '';

function queryEntityData(aiesec_token, entity, exchange_status, start_date, end_date){
    exportCustomizedAnalytics(aiesec_token, entity, "1626", exchange_status, start_date, end_date);
    exportCustomizedAnalytics(aiesec_token, "1626", entity, exchange_status, start_date, end_date);
}

function summonEntityNode(entityName){
    const body = document.querySelector(".graph-view");
    const div = document.createElement("div");
    div.textContent = entityName;
    div.style.display = "flex";
    div.style.alignItems = "center";
    div.style.justifyContent = "center";
    div.style.height = "50px";
    div.style.width = "100px";
    div.style.backgroundColor = "red";
    div.style.borderRadius = "6px";
    body.append(div);
}

document.getElementById("submitBtn").onclick = function(){
    const values = ids.map(id => document.getElementById(id)?.value);
    [aiesec_token, lc_name, product_name, exchange_status, start_date, end_date] = values;
    console.log(lc_name);
    console.log(aiesec_token);
    console.log(exchange_status);
    console.log(start_date);
    console.log(end_date);
    queryEntityData(aiesec_token, lc_name, exchange_status, start_date, end_date);
    summonEntityNode(lc_name);
}