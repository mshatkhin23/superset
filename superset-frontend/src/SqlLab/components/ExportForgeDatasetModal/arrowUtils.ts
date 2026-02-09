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

import { GenericDataType } from '@superset-ui/core';
import type { QueryColumn } from '@superset-ui/core';

export async function convertResultsToArrowIPC(
  columns: QueryColumn[],
  data: Record<string, unknown>[],
): Promise<Uint8Array> {
  const arrow = await import('apache-arrow');

  const arrowFields = columns.map(col => {
    let arrowType: arrow.DataType;
    switch (col.type_generic) {
      case GenericDataType.Numeric:
        arrowType = new arrow.Float64();
        break;
      case GenericDataType.Boolean:
        arrowType = new arrow.Bool();
        break;
      case GenericDataType.Temporal:
        arrowType = new arrow.Utf8();
        break;
      case GenericDataType.String:
      default:
        arrowType = new arrow.Utf8();
        break;
    }
    return arrow.Field.new(col.column_name, arrowType);
  });

  const arrowVectors = columns.map((col, idx) => {
    const values = data.map(row => row[col.column_name]);
    const field = arrowFields[idx];

    if (field.type instanceof arrow.Float64) {
      const nums = values.map(v => (v == null ? null : Number(v)));
      return arrow.vectorFromArray(nums, new arrow.Float64());
    }
    if (field.type instanceof arrow.Bool) {
      const bools = values.map(v => (v == null ? null : Boolean(v)));
      return arrow.vectorFromArray(bools, new arrow.Bool());
    }
    const strings = values.map(v => (v == null ? null : String(v)));
    return arrow.vectorFromArray(strings, new arrow.Utf8());
  });

  const table = new arrow.Table(
    Object.fromEntries(
      columns.map((col, idx) => [col.column_name, arrowVectors[idx]]),
    ),
  );

  return arrow.tableToIPC(table, 'stream');
}
