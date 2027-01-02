const ANALYTICS_BASE_URL = 'https://analytics.api.aiesec.org/v2/applications/analyze.json';
const GIS_GRAPHQL_URL = 'https://gis-api.aiesec.org/graphql';

function redactToken(text, token) {
  return token ? text.split(token).join('[REDACTED]') : text;
}

export async function getEntityNames(token, entityId) {
  console.info('[e2en] GIS committee lookup started', { entityId });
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

  let response;
  try {
    response = await fetch(GIS_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({ query }),
    });
  } catch (error) {
    console.error('[e2en] GIS committee request could not reach the server', {
      entityId,
      error,
    });
    throw error;
  }

  console.info('[e2en] GIS committee response received', {
    entityId,
    status: response.status,
    ok: response.ok,
  });

  if (!response.ok) {
    const errorText = redactToken(await response.text(), token);
    console.error('[e2en] GIS committee request failed', {
      entityId,
      status: response.status,
      statusText: response.statusText,
      body: errorText,
    });
    throw new Error(
      `GraphQL committee fetch failed: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`
    );
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    console.error('[e2en] GIS response was not valid JSON', { entityId, error });
    throw error;
  }

  const committee = result.data?.committee;
  if (!committee?.name) {
    console.warn('[e2en] GIS response did not contain a committee', {
      entityId,
      responseKeys: Object.keys(result),
      errors: result.errors,
    });
    return [];
  }

  const list = [{ id: String(committee.id), name: committee.name, isRoot: true }];
  if (committee.sub_office_count > 0 && Array.isArray(committee.suboffices)) {
    for (const sub of committee.suboffices) {
      list.push({ id: String(sub.id), name: sub.name, isRoot: false });
    }
  }
  console.info('[e2en] GIS committee lookup completed', {
    entityId,
    committeeCount: list.length,
    subOfficeCount: committee.sub_office_count,
  });
  return list;
}

async function getEntityNamesByIds(token, entityIds) {
  const ids = [...new Set(entityIds.map(String))].filter((id) => /^\d+$/.test(id));
  const nameById = new Map();
  if (!ids.length) return nameById;

  const selections = ids
    .map((id, index) => `entity${index}: committee(id: ${id}) { id name }`)
    .join('\n');
  const query = `query { ${selections} }`;

  console.info('[e2en] GIS lookup for partner IDs started', { entityCount: ids.length });

  let response;
  try {
    response = await fetch(GIS_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({ query }),
    });
  } catch (error) {
    console.error('[e2en] GIS partner ID lookup could not reach the server', {
      entityCount: ids.length,
      error,
    });
    throw error;
  }

  if (!response.ok) {
    const errorText = redactToken(await response.text(), token);
    console.error('[e2en] GIS partner ID lookup failed', {
      status: response.status,
      statusText: response.statusText,
      body: errorText,
    });
    throw new Error(
      `GraphQL partner lookup failed: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`
    );
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    console.error('[e2en] GIS partner ID response was not valid JSON', { error });
    throw error;
  }

  ids.forEach((id, index) => {
    const committee = result.data?.[`entity${index}`];
    if (committee?.name) nameById.set(String(committee.id), committee.name);
  });

  console.info('[e2en] GIS partner ID lookup completed', {
    requested: ids.length,
    resolved: nameById.size,
    errors: result.errors,
  });
  return nameById;
}

export async function fetchDirectionAnalytics({
  token,
  homeEntityId,
  hostEntityId,
  status,
  programme,
  startDate,
  endDate,
  direction, // 'outgoing' | 'incoming'
}) {
  const requestDetails = {
    direction,
    homeEntityId,
    hostEntityId,
    status,
    programme,
    startDate,
    endDate,
  };
  console.info('[e2en] Analytics request started', requestDetails);
  if (!token) {
    console.error('[e2en] Analytics request stopped: access token is missing', requestDetails);
    throw new Error('Access token is required.');
  }

  const url = new URL(ANALYTICS_BASE_URL);
  const params = {
    start_date: startDate,
    end_date: endDate,
    'e_to_e_v1[person_committee]': homeEntityId,
    'e_to_e_v1[opportunity_committee]': hostEntityId,
    'e_to_e_v1[status]': status,
    'programmes[]': String(programme),
    access_token: token,
  };

  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.append(k, String(v));
    }
  });

  let response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('[e2en] Analytics request could not reach the server', {
      ...requestDetails,
      error,
    });
    throw error;
  }

  console.info('[e2en] Analytics response received', {
    ...requestDetails,
    status: response.status,
    ok: response.ok,
    contentType: response.headers.get('content-type'),
  });

  if (!response.ok) {
    const errorText = redactToken(await response.text(), token);
    console.error('[e2en] Analytics API rejected the request', {
      ...requestDetails,
      status: response.status,
      statusText: response.statusText,
      body: errorText,
    });
    throw new Error(
      `${direction} API request failed: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`
    );
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    console.error('[e2en] Analytics response was not valid JSON', {
      ...requestDetails,
      error,
    });
    throw error;
  }

  console.info('[e2en] Analytics JSON parsed', {
    ...requestDetails,
    responseKeys: Object.keys(result),
    hasAnalytics: Boolean(result.analytics),
  });
  if (!result.analytics) {
    console.error('[e2en] Analytics response is missing the analytics property', {
      ...requestDetails,
      responseKeys: Object.keys(result),
      errors: result.errors,
    });
    throw new Error(`Invalid ${direction} response: missing analytics property`);
  }

  const partnerEntityId = direction === 'outgoing' ? hostEntityId : homeEntityId;
  const partnerNames = await getEntityNames(token, partnerEntityId).catch((error) => {
    console.warn('[e2en] Could not resolve partner entity names; using ID fallback', {
      ...requestDetails,
      partnerEntityId,
      error,
    });
    return [];
  });
  const nameById = new Map(partnerNames.map((e) => [e.id, e.name]));

  // Aggregate by partner ID (summing buckets across sub-offices)
  const aggregated = new Map();
  const addCount = (id, count) => {
    const key = String(id);
    const val = Number(count) || 0;
    aggregated.set(key, (aggregated.get(key) || 0) + val);
  };

  const totalApps = result.analytics.total_applications;
  console.info('[e2en] Aggregating analytics buckets', {
    ...requestDetails,
    hasTotalApplications: Boolean(totalApps),
    totalApplicationsCount: totalApps?.doc_count,
    partnerBucketCount: totalApps?.buckets?.buckets?.length || 0,
    homeBucketCount: totalApps?.children?.buckets?.length || 0,
  });
  if (direction === 'incoming' && totalApps?.children?.buckets?.length) {
    for (const homeBucket of totalApps.children.buckets) {
      const hostBuckets = homeBucket.children?.buckets || [];
      if (hostBuckets.length) {
        const applicantCount = hostBuckets.reduce(
          (sum, hostBucket) =>
            sum + (Number(hostBucket.applicants?.value ?? hostBucket.doc_count ?? 0) || 0),
          0
        );
        addCount(homeBucket.key, applicantCount);
      } else {
        addCount(homeBucket.key, homeBucket.applicants?.value ?? homeBucket.doc_count ?? 0);
      }
    }
  } else if (totalApps?.buckets?.buckets?.length) {
    for (const bucket of totalApps.buckets.buckets) {
      addCount(bucket.key, bucket.applicants?.value ?? bucket.doc_count ?? 0);
    }
  } else if (totalApps?.children?.buckets?.length) {
    for (const homeBucket of totalApps.children.buckets) {
      if (homeBucket.children?.buckets?.length) {
        for (const hostBucket of homeBucket.children.buckets) {
          addCount(hostBucket.key, hostBucket.applicants?.value ?? hostBucket.doc_count ?? 0);
        }
      }
    }
  } else if (totalApps?.doc_count !== undefined) {
    addCount(partnerEntityId, totalApps.applicants?.value ?? totalApps.doc_count ?? 0);
  }

  const missingNameIds = [...aggregated.keys()].filter((id) => !nameById.has(id));
  if (missingNameIds.length) {
    try {
      const resolvedNames = await getEntityNamesByIds(token, missingNameIds);
      resolvedNames.forEach((name, id) => nameById.set(id, name));
    } catch (error) {
      console.warn('[e2en] Could not resolve all partner names; using ID fallback', {
        ...requestDetails,
        missingEntityCount: missingNameIds.length,
        error,
      });
    }
  }

  const rows = Array.from(aggregated.entries()).map(([id, applicant]) => {
    const name = nameById.get(id) || `Entity ${id}`;
    return direction === 'outgoing'
      ? { host_id: id, host_name: name, applicant }
      : { home_id: id, home_name: name, applicant };
  });
  console.info('[e2en] Analytics request completed', {
    ...requestDetails,
    partnerCount: rows.length,
    applicantTotal: rows.reduce((sum, row) => sum + row.applicant, 0),
  });
  return rows;
}

export function buildEnvelope({ programme, startDate, endDate, status, rootEntity, outgoing, incoming }) {
  const payload = {
    programme: Number(programme),
    start_date: startDate,
    end_date: endDate,
    status,
    root_entity: rootEntity,
    outgoing: outgoing ?? [],
    incoming: incoming ?? [],
  };
  console.info('[e2en] Analytics envelope built', {
    programme: payload.programme,
    startDate: payload.start_date,
    endDate: payload.end_date,
    status: payload.status,
    outgoingCount: payload.outgoing.length,
    incomingCount: payload.incoming.length,
  });
  return payload;
}