export type Category = {
  category_id: string;
  category_name: string;
}

export const getAllCategories = async (): Promise<Array<Category>> => {
  const url = new URL(`https://freedom4all.pro:443/player_api.php?username=REDACTED-USERNAME&password=REDACTED-PASSWORD&action=get_live_categories`);

  const response = await fetch(url,
    {
      method: 'GET',
    }
  );

  if (!response.ok) {
    throw new Error('Unable to fetch all categories')
  }

  const data = await response.json() as Array<Category>;

  return data;
}

export type Stream = {
  num: number;
  name: string;
  stream_type: string;
  stream_id: number;
  stream_icon: string;
  epg_channel_id: string;
  added: string;
  is_adult: string;
  category_id: string;
  custom_sid: string;
  tv_archive: number;
  direct_source: string;
  tv_archive_duration: number;
}

export const getStreamsByCategory = async (categoryId: string): Promise<Array<Stream>> => {
  const url = new URL(`https://freedom4all.pro:443/player_api.php?username=REDACTED-USERNAME&password=REDACTED-PASSWORD&action=get_live_streams&category_id=${categoryId}`);

  const response = await fetch(url,
    {
      method: 'GET',
    }
  );

  if (!response.ok) {
    throw new Error(`Unable to fetch streams for category ${categoryId}`)
  }

  const data = await response.json() as Array<Stream>;

  return data;
}

export type ElectonicProgramGuide = {
  id: string;
  epg_id: string;
  channel_id: string;
  start: string;
  end: string;
  lang: string;
  title: string;
  description: string;
  start_timestamp: number;
  stop_timestamp: number;
  now_playing: number;
  has_archive: number;
}

export const getStreamElectronicProgramGuide = async (streamId: number): Promise<Array<ElectonicProgramGuide>> => {
  const url = new URL(`https://freedom4all.pro:443/player_api.php?username=REDACTED-USERNAME&password=REDACTED-PASSWORD&action=get_simple_data_table&stream_id=${streamId}`);

  const response = await fetch(url,
    {
      method: 'GET',
    }
  );

  if (!response.ok) {
    throw new Error(`Unable to fetch streams for stream ID ${streamId}`)
  }

  const data = await response.json() as { epg_listings: Array<ElectonicProgramGuide> };

  // Decode base64 encoded title and description fields
  return data.epg_listings.map(epg => ({
    ...epg,
    title: epg.title ? atob(epg.title) : epg.title,
    description: epg.description ? atob(epg.description) : epg.description,
  }));
}
