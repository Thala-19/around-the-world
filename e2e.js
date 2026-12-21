
// Generated CSV Export Code - JavaScript
// Generated from URL: https://expa.aiesec.org/analytics/e2e?filters[status]=approved&filters[host_entity]=2871&filters[time_period][from]=2025-02-01&filters[time_period][to]=2026-01-31&filters[home_entity]=1630&filters[products]=8
async function exportCustomizedAnalyticsCSV() {
  // HARDCODED CONFIGURATION - Update these values
  const AIESEC_TOKEN = 'QHTF2vvhw8NzVb1f5gSZ0a23KIAa8RxHR90Qq6jOY-M'; // Automatically provided by authentication
  const ANALYTICS_BASE_URL = 'https://analytics.api.aiesec.org/v2/applications/analyze.json';
  
  console.log('E2E Analytics Export started at:', new Date().toISOString());
  
  // Parsed parameters from your URL
  const HOME_ENTITY_ID = '1630';
  const HOST_ENTITY_ID = '2871';

  const QUERY_PARAMS = {
  "start_date": "2025-02-01",
  "end_date": "2026-01-31",
  "e_to_e_v1[person_committee]": "1630",
  "e_to_e_v1[opportunity_committee]": "2871",
  "e_to_e_v1[status]": "approved",
  "programmes[]": "7"
};

  function isValidEntityId(value) {
    if (value === null) return false;
    const parsed = parseInt(value, 10);
    return !isNaN(parsed);
  }

  async function getEntityNames(entityId) {
    const query = `
      query {
        committee(id: ${entityId}) {
            id
            name
            sub_office_count
            suboffices {
                id
                name
            }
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

      if (result.data?.committee?.name && result.data?.committee?.sub_office_count === 0) {
        return [{"id": result.data.committee.id, "name": result.data.committee.name}];
      } else if (result.data?.committee?.name && result.data?.committee?.sub_office_count > 0) {
        return [
          {"id": result.data.committee.id, "name": result.data.committee.name}, 
          ...result.data.committee.suboffices.map(sub => ({ "id": sub.id, "name": sub.name }))
        ];
      } else {
        console.warn(`No committee found for ID ${entityId}`, result);
        return [];
      }
    } catch (error) {
      console.warn(`Error fetching committee data for ID ${entityId}:`, error);
      return [];
    }
  }

  try {
    if (!AIESEC_TOKEN || AIESEC_TOKEN === 'YOUR_AIESEC_TOKEN') {
      throw new Error('Please update AIESEC_TOKEN with your actual token or authenticate via the web interface');
    }

    console.log('Making API request with hardcoded parameters...');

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
    
    // Check if response structure exists
    if (!result.analytics) {
      console.error('No analytics property found in response:', result);
      throw new Error('Invalid API response structure: missing analytics property');
    }
    
    const data = result.analytics;

    console.log('Data received, building CSV...');

  // Function to build data matrix from API response
  function buildDataMatrix(analyticsData) {
    const homeToHostMap = new Map();

    // First, add the root level data (main home to main host)
    if (analyticsData.total_applications?.doc_count !== undefined) {
      if (!homeToHostMap.has(HOME_ENTITY_ID)) {
        homeToHostMap.set(HOME_ENTITY_ID, new Map());
      }
      homeToHostMap.get(HOME_ENTITY_ID).set(HOST_ENTITY_ID, {
        applications: analyticsData.total_applications.doc_count || 0,
        applicants: analyticsData.total_applications.applicants?.value || 0
      });
    }
    
    // The buckets.buckets contains the breakdown by HOST entities across all data
    // This represents the main home entity's breakdown by host entities
    if (analyticsData.total_applications?.buckets?.buckets) {
      if (!homeToHostMap.has(HOME_ENTITY_ID)) {
        homeToHostMap.set(HOME_ENTITY_ID, new Map());
      }
      
      analyticsData.total_applications.buckets.buckets.forEach(hostBucket => {
        const hostEntityId = hostBucket.key;
        homeToHostMap.get(HOME_ENTITY_ID).set(hostEntityId, {
          applications: hostBucket.doc_count || 0,
          applicants: hostBucket.applicants?.value || 0
        });
      });
    }
    
    // The children.buckets contains sub-home entities and their breakdown by host entities
    if (analyticsData.total_applications?.children?.buckets) {
      analyticsData.total_applications.children.buckets.forEach(homeBucket => {
        const homeEntityId = homeBucket.key;
        
        if (!homeToHostMap.has(homeEntityId)) {
          homeToHostMap.set(homeEntityId, new Map());
        }
        
        // Parse host entities for this sub-home entity
        if (homeBucket.children?.buckets) {
          homeBucket.children.buckets.forEach(hostBucket => {
            const hostEntityId = hostBucket.key;
            homeToHostMap.get(homeEntityId).set(hostEntityId, {
              applications: hostBucket.doc_count || 0,
              applicants: hostBucket.applicants?.value || 0
            });
          });
        }
      });
    }
    
    return homeToHostMap;
  }


    // Get entity names
    let homeEntityNames = [];
    let hostEntityNames = [];

    if (isValidEntityId(HOME_ENTITY_ID)) {
      try {
        homeEntityNames = await getEntityNames(HOME_ENTITY_ID);
      } catch (error) {
        console.warn(`Failed to fetch names for home entity ${HOME_ENTITY_ID}:`, error);
      }
    }

    if (isValidEntityId(HOST_ENTITY_ID)) {
      try {
        hostEntityNames = await getEntityNames(HOST_ENTITY_ID);
      } catch (error) {
        console.warn(`Failed to fetch names for host entity ${HOST_ENTITY_ID}:`, error);
      }
    }

    // Build data matrix
    const dataMatrix = buildDataMatrix(data);
    
    // Create entity ID to name mapping
    const homeEntityMap = new Map();
    homeEntityNames.forEach(entity => {
      homeEntityMap.set(entity.id.toString(), entity.name);
    });

    const hostEntityMap = new Map();
    hostEntityNames.forEach(entity => {
      hostEntityMap.set(entity.id.toString(), entity.name);
    });

    // Use ALL entities from the fetched names, not just those with data
    const allHomeEntityIds = homeEntityNames.map(entity => entity.id.toString());
    const allHostEntityIds = hostEntityNames.map(entity => entity.id.toString());

    // Build CSV rows
    const rows = [];
    
    // Create header row
    const headerRow = ['Entity'];
    
    allHostEntityIds.forEach(hostId => {
      const hostName = hostEntityMap.get(hostId) || `Host ${hostId}`;
      headerRow.push(`${hostName}-Applications`, `${hostName}-Applicants`);
    });
    rows.push(headerRow);

    // Create data rows
    allHomeEntityIds.forEach(homeId => {
      const homeName = homeEntityMap.get(homeId) || `Home ${homeId}`;
      const row = [homeName];
      
      allHostEntityIds.forEach(hostId => {
        const hostData = dataMatrix.get(homeId)?.get(hostId);
        if (hostData) {
          row.push(hostData.applications, hostData.applicants);
        } else {
          row.push('-', '-');
        }
      });
      
      rows.push(row);
    });
    // Convert to CSV string
    const csvContent = rows.map(row => 
      row.map(cell => {
        const cellString = cell.toString();
        if (cellString.includes(',') || cellString.includes('"') || cellString.includes('\n')) {
          return '"' + cellString.replace(/"/g, '""') + '"';
        }
        return cellString;
      }).join(',')
    ).join('\n');

    // Download CSV
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `e2e-analytics-export-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    console.log('CSV export completed successfully!');
    console.log('Preview of data structure:', dataMatrix);
    alert('CSV exported successfully!');
    
  } catch (error) {
    console.error('Error during CSV export:', error);
    alert(`Export failed: ${error.message}`);
  }
}

// Execute the function
exportCustomizedAnalyticsCSV().catch(console.error);