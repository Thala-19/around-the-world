import {
    exportCustomizedAnalytics
} from './e2ec.js'

const ids = ['aiesec_token', 'lc_name','product_name', 'exchange_status', 'start_date', 'end_date'];
let [aiesec_token, lc_name, product_name, exchange_status, start_date, end_date] = '';

document.getElementById("submitBtn").onclick = function(){
    const values = ids.map(id => document.getElementById(id)?.value);
    [aiesec_token, lc_name, product_name, exchange_status, start_date, end_date] = values;
    console.log(lc_name);
    console.log(aiesec_token);
    console.log(exchange_status);
    console.log(start_date);
    console.log(end_date);
    exportCustomizedAnalytics(aiesec_token, lc_name, "1626", exchange_status, start_date, end_date);
    exportCustomizedAnalytics(aiesec_token, "1626", lc_name, exchange_status, start_date, end_date);
}