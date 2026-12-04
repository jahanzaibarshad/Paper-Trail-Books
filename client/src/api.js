import axios from 'axios';
const http = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 15000 });
export async function api(path, { token, method = 'GET', body, signal } = {}) {
  try {
    return (
      await http.request({
        url: path,
        method,
        data: body,
        signal,
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
    ).data;
  } catch (failure) {
    const error = new Error(
      axios.isCancel(failure)
        ? 'Request cancelled.'
        : failure.response?.data?.message ||
            (failure.code === 'ECONNABORTED'
              ? 'Request timed out. Check saved records before retrying.'
              : 'Cannot reach Paper Trail. Check that the API and database are connected.'),
    );
    if (axios.isCancel(failure)) error.name = 'AbortError';
    error.status = failure.response?.status;
    throw error;
  }
}
