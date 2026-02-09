/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { useState, useRef, useCallback } from 'react';
import type { QueryColumn } from '@superset-ui/core';
import { convertResultsToArrowIPC } from './arrowUtils';

export type ForgeExportStatus =
  | 'idle'
  | 'loading'
  | 'uploading'
  | 'success'
  | 'error';

interface ForgeExportState {
  status: ForgeExportStatus;
  error: string | null;
  rowsWritten: number | null;
}

export interface ForgeDatasetSummary {
  name: string;
  project: string;
  description?: string;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function listDatasets(
  baseUrl: string,
  token: string,
  project: string,
): Promise<ForgeDatasetSummary[]> {
  const url = `${baseUrl}/api/v1/datasets/metadata/summary?project=${encodeURIComponent(project)}`;
  const resp = await fetch(url, { headers: authHeaders(token) });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Failed to list datasets: ${resp.status} ${text}`);
  }
  return resp.json();
}

async function createDatasetMetadata(
  baseUrl: string,
  token: string,
  project: string,
  name: string,
  description: string,
): Promise<void> {
  const url = `${baseUrl}/api/v1/datasets/metadata`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ project, name, description }),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Failed to create dataset: ${resp.status} ${text}`);
  }
}

async function streamData(
  baseUrl: string,
  token: string,
  project: string,
  name: string,
  arrowData: Uint8Array,
  signal?: AbortSignal,
): Promise<number> {
  const url = `${baseUrl}/api/v1/datasets/${encodeURIComponent(project)}/${encodeURIComponent(name)}/data/stream`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/vnd.apache.arrow.stream',
    },
    body: arrowData,
    signal,
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Failed to stream data: ${resp.status} ${text}`);
  }
  const result = await resp.json();
  return result.rows_written ?? 0;
}

export function useForgeExport() {
  const [state, setState] = useState<ForgeExportState>({
    status: 'idle',
    error: null,
    rowsWritten: null,
  });

  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState({ status: 'idle', error: null, rowsWritten: null });
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState(prev => ({
      ...prev,
      status: prev.status === 'uploading' ? 'idle' : prev.status,
    }));
  }, []);

  const exportToNewDataset = useCallback(
    async (
      baseUrl: string,
      token: string,
      project: string,
      name: string,
      description: string,
      columns: QueryColumn[],
      data: Record<string, unknown>[],
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        setState({ status: 'loading', error: null, rowsWritten: null });

        await createDatasetMetadata(baseUrl, token, project, name, description);

        setState(prev => ({ ...prev, status: 'uploading' }));

        const arrowData = await convertResultsToArrowIPC(columns, data);
        const rowsWritten = await streamData(
          baseUrl,
          token,
          project,
          name,
          arrowData,
          controller.signal,
        );

        setState({ status: 'success', error: null, rowsWritten });
      } catch (err: unknown) {
        if ((err as Error).name === 'AbortError') return;
        setState({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
          rowsWritten: null,
        });
      }
    },
    [],
  );

  const exportToExistingDataset = useCallback(
    async (
      baseUrl: string,
      token: string,
      project: string,
      name: string,
      columns: QueryColumn[],
      data: Record<string, unknown>[],
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        setState({ status: 'uploading', error: null, rowsWritten: null });

        const arrowData = await convertResultsToArrowIPC(columns, data);
        const rowsWritten = await streamData(
          baseUrl,
          token,
          project,
          name,
          arrowData,
          controller.signal,
        );

        setState({ status: 'success', error: null, rowsWritten });
      } catch (err: unknown) {
        if ((err as Error).name === 'AbortError') return;
        setState({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
          rowsWritten: null,
        });
      }
    },
    [],
  );

  return {
    ...state,
    reset,
    cancel,
    exportToNewDataset,
    exportToExistingDataset,
  };
}
