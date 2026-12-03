import { createModuleBinding } from "../../../shared/ui/module-binding";
import type { DocumentsUseCases } from "../application/commands";
import type { DocumentsData } from "../application/queries";
const binding = createModuleBinding<DocumentsUseCases, DocumentsData>("Documents");
export const DocumentsProvider = binding.Provider;
export const useDocumentsCommands = binding.useCommands;
export const useDocumentsData = binding.useData;

import type { A5IntakeUseCases } from "../application/intake-commands";
import type { IntakeData } from "../domain/intake";
const intake = createModuleBinding<A5IntakeUseCases, IntakeData>("A5 intake");
export const A5IntakeProvider = intake.Provider;
export const useA5IntakeCommands = intake.useCommands;
export const useA5IntakeData = intake.useData;

import type { FolderIntakeUseCases } from "../application/folder-commands";
import type { FolderCheckData } from "../domain/folder";
const folders = createModuleBinding<FolderIntakeUseCases, FolderCheckData>("Folder intake");
export const FolderIntakeProvider = folders.Provider;
export const useFolderIntakeCommands = folders.useCommands;
export const useFolderIntakeData = folders.useData;

import type { DriveBatchUseCases } from "../application/drive-batch-commands";
import type { DriveBatchData } from "../domain/drive-batch";
const driveBatches = createModuleBinding<DriveBatchUseCases, DriveBatchData>("Drive batch");
export const DriveBatchProvider = driveBatches.Provider;
export const useDriveBatchCommands = driveBatches.useCommands;
export const useDriveBatchData = driveBatches.useData;

export {
  SpreadsheetReadingsProvider,
  useOwnerEstimateReading,
  useUnfinishedReadings,
} from "./reading/SpreadsheetReadingsProvider";
