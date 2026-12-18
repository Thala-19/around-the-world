// Generated CSV Export Code - JavaScript
// Generated from URL: https://www.expa-v4.aiesec.org/analytics/performance?filters%5Bentity%5D=504&filters%5Bstatus%5D=approved%2Crealized&filters%5Bproducts%5D=oGV&filters%5Btime_period%5D%5Bfrom%5D=2025-02-01&filters%5Btime_period%5D%5Bto%5D=2026-01-31

async function exportCustomizedAnalyticsCSV() {
  const AIESEC_TOKEN = process.env.AIESEC_TOKEN;
  const ANALYTICS_BASE_URL = 'https://analytics.api.aiesec.org/v2/applications/analyze.json';
  
  console.log('Analytics Export started at:', new Date().toISOString());
  
  // Parsed parameters from your URL
  const MAIN_ENTITY_ID = '1626';
  const PRODUCTS = [
  "oGV"
];
  const STATUSES = [
  "approved",
  "realized"
];
  const QUERY_PARAMS = {
  "start_date": "2025-02-01",
  "end_date": "2026-01-31",
  "performance_v3[office_id]": "1626"
};

  // Constants
  const COLUMN_DISPLAY_NAMES = {
  "open": "Open",
  "applied": "Applied",
  "matched": "Accepted by host",
  "an_accepted": "Accepted",
  "approved": "Approved",
  "realized": "Realized",
  "remote_realized": "Remote Realized",
  "finished": "Finished",
  "completed": "Completed"
};
  const PRODUCT_ID_MAP = {
  "1": "GV (old)",
  "2": "GT",
  "5": "GE",
  "7": "GV",
  "8": "GTa",
  "9": "GTe"
};

  // Helper functions
  function getProductKey(product, status) {
    if (product === 'ICX') return 'open_icx';
    if (product === 'OGX') return 'open_ogx';
    
    const direction = product.startsWith('i') ? 'i' : 'o';
    const productType = product.substring(1);
    
    const productId = Object.entries(PRODUCT_ID_MAP).find(([_, name]) => 
      name === productType
    )?.[0];
    
    if (!productId) return '';
    
    if (status === 'open') {
      return `open_${direction}_programme_${productId}`;
    }
    
    return `${direction}_${status}_${productId}`;
  }

  function getCellValue(entityData, product, status, type) {
    const key = getProductKey(product, status);
    if (!key || !entityData[key]) return 0;
    
    const metric = entityData[key];
    
    if (status === 'open') {
      return metric.doc_count || 0;
    }
    
    if (type === 'APL') {
      return metric.doc_count || 0;
    } else {
      return metric.applicants?.value || 0;
    }
  }

  function getStatusTotalValue(entityData, status, type) {
    const key = `${status}_total`;
    if (!entityData[key]) return 0;
    
    const metric = entityData[key];
    
    if (type === 'APL') {
      return metric.doc_count || 0;
    } else {
      return metric.applicants?.value || 0;
    }
  }

  function isValidEntityId(value) {
    if (value === null) return false;
    const parsed = parseInt(value, 10);
    return !isNaN(parsed);
  }

  function shouldShowTotals() {
    const sortedProducts = [...PRODUCTS].sort();
    const defaultProducts = ['ICX', 'OGX', 'iGV', 'iGTe', 'iGTa', 'oGV', 'oGTa', 'oGTe'].sort();
    return JSON.stringify(sortedProducts) === JSON.stringify(defaultProducts);
  }

  function getProductsForStatus(status) {
    if (status === 'open') {
      return PRODUCTS;
    } else {
      return PRODUCTS.filter(p => p !== 'ICX' && p !== 'OGX');
    }
  }

  function getAllEntities(data) {
    const mainEntity = MAIN_ENTITY_ID;
    const subEntities = [];
    
    Object.keys(data).forEach(key => {
      if (isValidEntityId(key) && key !== MAIN_ENTITY_ID) {
        subEntities.push(key);
      }
    });
    
    return [mainEntity, ...subEntities];
  }

  function getEntityData(data, entityId) {
    if (entityId === MAIN_ENTITY_ID) {
      return data;
    }
    return data[entityId];
  }

  async function getEntityName(entityId) {
    const query = `
      query {
        committee(id: ${entityId}) {
          name
        }
      }
    `;
    
    try {
      const response = await fetch('https://gis-api.aiesec.org/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': AIESEC_TOKEN,
        },
        body: JSON.stringify({ query }),
      });

      const result = await response.json();

      if (result.data?.committee?.name) {
        return result.data.committee.name;
      } else {
        console.warn(`No committee found for ID ${entityId}`, result);
        return `Entity ${entityId}`;
      }
    } catch (error) {
      console.warn(`Error fetching committee data for ID ${entityId}:`, error);
      return `Entity ${entityId}`;
    }
  }

  try {
    if (!AIESEC_TOKEN || AIESEC_TOKEN === 'YOUR_TOKEN_HERE') {
      throw new Error('Set AIESEC_TOKEN in .env or the environment before running this script');
    }

    console.log('Making API request with configured parameters...');

    const apiUrl = new URL(ANALYTICS_BASE_URL);
    Object.entries(QUERY_PARAMS).forEach(([key, value]) => {
      if (value) {
        apiUrl.searchParams.append(key, value.toString());
      }
    });
    apiUrl.searchParams.append('access_token', AIESEC_TOKEN);

    const response = await fetch(apiUrl.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API error response:', errorText);
      throw new Error(`API request failed: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    const data = result.response;

    console.log('Data received, building CSV...');

    const entities = getAllEntities(data);
    const entityNames = {};
    
    for (const entityId of entities) {
      if (isValidEntityId(entityId)) {
        try {
          entityNames[entityId] = await getEntityName(entityId);
        } catch (error) {
          console.warn(`Failed to fetch name for entity ${entityId}:`, error);
          entityNames[entityId] = `Entity ${entityId}`;
        }
      }
    }

    // Sort entities: main entity first, then subentities alphabetically by name
    const sortedEntities = [MAIN_ENTITY_ID];
    const subEntities = entities.filter(id => id !== MAIN_ENTITY_ID);
    subEntities.sort((a, b) => {
      const nameA = entityNames[a] || `Entity ${a}`;
      const nameB = entityNames[b] || `Entity ${b}`;
      return nameA.localeCompare(nameB);
    });
    sortedEntities.push(...subEntities);

    const headers = ['Entity'];
    
    STATUSES.forEach(status => {
      const statusProducts = getProductsForStatus(status);
      const isOpenStatus = status === 'open';
      const displayName = COLUMN_DISPLAY_NAMES[status] || status;
      
      if (!isOpenStatus && shouldShowTotals()) {
        headers.push(`${displayName} - Total APL`);
        headers.push(`${displayName} - Total PPL`);
      }
      
      statusProducts.forEach(product => {
        if (isOpenStatus) {
          headers.push(`${displayName} - ${product}`);
        } else {
          headers.push(`${displayName} - ${product} APL`);
          headers.push(`${displayName} - ${product} PPL`);
        }
      });
    });

    const rows = [headers];
    
    sortedEntities.forEach(entityId => {
      const entityData = getEntityData(data, entityId);
      if (!entityData) return;
      
      const entityName = entityNames[entityId] || `Entity ${entityId}`;
      const row = [entityName];
      
      STATUSES.forEach(status => {
        const statusProducts = getProductsForStatus(status);
        const isOpenStatus = status === 'open';
        
        if (!isOpenStatus && shouldShowTotals()) {
          row.push(getStatusTotalValue(entityData, status, 'APL').toString());
          row.push(getStatusTotalValue(entityData, status, 'PPL').toString());
        }
        
        statusProducts.forEach(product => {
          if (isOpenStatus) {
            row.push(getCellValue(entityData, product, status, 'APL').toString());
          } else {
            row.push(getCellValue(entityData, product, status, 'APL').toString());
            row.push(getCellValue(entityData, product, status, 'PPL').toString());
          }
        });
      });
      
      rows.push(row);
    });

    const csvContent = rows.map(row => 
      row.map(cell => {
        const cellString = cell.toString();
        if (cellString.includes(',') || cellString.includes('"') || cellString.includes('\n')) {
          return '"' + cellString.replace(/"/g, '""') + '"';
        }
        return cellString;
      }).join(',')
    ).join('\n');

    const filename = `analytics-export-${new Date().toISOString().split('T')[0]}.csv`;
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filename, csvContent, 'utf8');

    console.log(`CSV export completed successfully: ${filename}`);
    
  } catch (error) {
    console.error('Error during CSV export:', error);
    process.exitCode = 1;
  }
}

exportCustomizedAnalyticsCSV().catch(console.error);