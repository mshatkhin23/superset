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

import { useState, useEffect, useCallback } from 'react';
import { t } from '@apache-superset/core';
import { styled, Alert } from '@apache-superset/core/ui';
import { Radio, RadioChangeEvent } from '@superset-ui/core/components/Radio';
import {
  Button,
  Modal,
  Input,
  Select,
  Icons,
  Flex,
} from '@superset-ui/core/components';
import type { QueryColumn } from '@superset-ui/core';
import { addSuccessToast } from 'src/components/MessageToasts/actions';
import {
  getItem,
  setItem,
  LocalStorageKeys,
} from 'src/utils/localStorageHelpers';
import {
  useForgeExport,
  listDatasets,
  type ForgeDatasetSummary,
} from './useForgeExport';

interface ExportForgeDatasetModalProps {
  visible: boolean;
  onHide: () => void;
  columns: QueryColumn[];
  data: Record<string, unknown>[];
}

enum ExportMode {
  New = 1,
  Existing = 2,
}

const Styles = styled.div`
  ${({ theme }) => `
    .forge-body {
      display: flex;
      flex-direction: column;
      gap: ${theme.sizeUnit * 4}px;
      padding: ${theme.sizeUnit * 4}px ${theme.sizeUnit * 6}px;
    }

    .forge-field {
      display: flex;
      flex-direction: column;
      gap: ${theme.sizeUnit}px;
    }

    .forge-field-label {
      font-weight: ${theme.fontWeightBold};
      color: ${theme.colorText};
    }

    .forge-radio-group {
      display: flex;
      flex-direction: column;
      gap: ${theme.sizeUnit * 4}px;
    }

    .forge-radio-option {
      display: flex;
      flex-direction: column;
      gap: ${theme.sizeUnit * 2}px;
    }

    .forge-radio {
      margin: 0;
      .ant-radio {
        margin-right: ${theme.sizeUnit * 2}px;
      }
    }
  `}
`;

export const ExportForgeDatasetModal = ({
  visible,
  onHide,
  columns,
  data,
}: ExportForgeDatasetModalProps) => {
  const [apiUrl, setApiUrl] = useState(
    () => getItem(LocalStorageKeys.ForgeApiUrl, '') || '',
  );
  const [jwtToken, setJwtToken] = useState(
    () => getItem(LocalStorageKeys.ForgeJwtToken, '') || '',
  );
  const [project, setProject] = useState('');
  const [exportMode, setExportMode] = useState<ExportMode>(ExportMode.New);
  const [datasetName, setDatasetName] = useState('');
  const [description, setDescription] = useState('');
  const [existingDataset, setExistingDataset] = useState<string | undefined>();
  const [existingDatasets, setExistingDatasets] = useState<
    ForgeDatasetSummary[]
  >([]);
  const [loadingDatasets, setLoadingDatasets] = useState(false);

  const {
    status,
    error,
    rowsWritten,
    reset,
    exportToNewDataset,
    exportToExistingDataset,
  } = useForgeExport();

  useEffect(() => {
    if (apiUrl) {
      setItem(LocalStorageKeys.ForgeApiUrl, apiUrl);
    }
  }, [apiUrl]);

  useEffect(() => {
    if (jwtToken) {
      setItem(LocalStorageKeys.ForgeJwtToken, jwtToken);
    }
  }, [jwtToken]);

  const fetchDatasets = useCallback(async () => {
    if (!apiUrl || !jwtToken || !project) return;
    setLoadingDatasets(true);
    try {
      const datasets = await listDatasets(apiUrl, jwtToken, project);
      setExistingDatasets(datasets);
    } catch {
      setExistingDatasets([]);
    } finally {
      setLoadingDatasets(false);
    }
  }, [apiUrl, jwtToken, project]);

  useEffect(() => {
    if (exportMode === ExportMode.Existing && project) {
      fetchDatasets();
    }
  }, [exportMode, project, fetchDatasets]);

  useEffect(() => {
    if (status === 'success') {
      addSuccessToast(
        t('Exported %(rows)s rows to Forge dataset', {
          rows: rowsWritten ?? data.length,
        }),
      );
      onHide();
      reset();
    }
  }, [status, rowsWritten, data.length, onHide, reset]);

  const handleClose = () => {
    reset();
    onHide();
  };

  const handleExport = () => {
    if (exportMode === ExportMode.New) {
      exportToNewDataset(
        apiUrl,
        jwtToken,
        project,
        datasetName,
        description,
        columns,
        data,
      );
    } else if (existingDataset) {
      exportToExistingDataset(
        apiUrl,
        jwtToken,
        project,
        existingDataset,
        columns,
        data,
      );
    }
  };

  const isExporting = status === 'loading' || status === 'uploading';

  const canExport =
    apiUrl &&
    jwtToken &&
    project &&
    (exportMode === ExportMode.New ? datasetName : existingDataset) &&
    !isExporting;

  return (
    <Modal
      show={visible}
      name={t('Export to Forge Dataset')}
      title={t('Export to Forge Dataset')}
      onHide={handleClose}
      footer={
        <Flex align="center" justify="flex-end" gap="8px">
          <Button onClick={handleClose}>{t('Cancel')}</Button>
          <Button
            buttonStyle="primary"
            disabled={!canExport}
            onClick={handleExport}
            loading={isExporting}
          >
            {t('Export')}
          </Button>
        </Flex>
      }
    >
      <Styles>
        <div className="forge-body">
          {error && <Alert type="error" message={error} showIcon closable />}

          <div className="forge-field">
            <span className="forge-field-label">{t('Forge API URL')}</span>
            <Input
              value={apiUrl}
              onChange={e => setApiUrl(e.target.value)}
              placeholder="https://forge.example.com"
              data-test="forge-api-url"
            />
          </div>

          <div className="forge-field">
            <span className="forge-field-label">{t('JWT Token')}</span>
            <Input.Password
              value={jwtToken}
              onChange={e => setJwtToken(e.target.value)}
              placeholder={t('Paste your token')}
              data-test="forge-jwt-token"
            />
          </div>

          <div className="forge-field">
            <span className="forge-field-label">{t('Project')}</span>
            <Input
              value={project}
              onChange={e => setProject(e.target.value)}
              placeholder={t('Project name')}
              data-test="forge-project"
            />
          </div>

          <Radio.Group
            onChange={(e: RadioChangeEvent) =>
              setExportMode(Number(e.target.value))
            }
            value={exportMode}
            className="forge-radio-group"
          >
            <div className="forge-radio-option">
              <Radio className="forge-radio" value={ExportMode.New}>
                {t('Create new dataset')}
              </Radio>
              {exportMode === ExportMode.New && (
                <>
                  <div className="forge-field">
                    <span className="forge-field-label">
                      {t('Dataset name')}
                    </span>
                    <Input
                      value={datasetName}
                      onChange={e => setDatasetName(e.target.value)}
                      placeholder={t('Dataset name')}
                      data-test="forge-dataset-name"
                    />
                  </div>
                  <div className="forge-field">
                    <span className="forge-field-label">
                      {t('Description')}
                    </span>
                    <Input.TextArea
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder={t('Optional description')}
                      rows={2}
                      data-test="forge-description"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="forge-radio-option">
              <Radio className="forge-radio" value={ExportMode.Existing}>
                {t('Append to existing dataset')}
              </Radio>
              {exportMode === ExportMode.Existing && (
                <div className="forge-field">
                  <span className="forge-field-label">
                    {t('Existing dataset')}
                  </span>
                  <Select
                    showSearch
                    placeholder={t('Select a dataset')}
                    ariaLabel={t('Existing dataset')}
                    value={existingDataset}
                    onChange={value => setExistingDataset(value as string)}
                    options={existingDatasets.map(ds => ({
                      value: ds.name,
                      label: ds.name,
                    }))}
                    loading={loadingDatasets}
                    data-test="forge-existing-dataset"
                  />
                </div>
              )}
            </div>
          </Radio.Group>
        </div>
      </Styles>
    </Modal>
  );
};

export default ExportForgeDatasetModal;
