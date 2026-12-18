const ids = ['aiesec_token', 'product_name', 'exchange_status', 'lc_name', 'start_date', 'end_date'];
let [aiesec_token, product_name, exchange_status, lc_name, start_date, end_date] = '';

document.getElementById("submitBtn").onclick = function(){
    const values = ids.map(id => document.getElementById(id)?.value);
    [aiesec_token, product_name, exchange_status, lc_name, start_date, end_date] = values;
    console.log(aiesec_token);
    console.log(start_date);
}